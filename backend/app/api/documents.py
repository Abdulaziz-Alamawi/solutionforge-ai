import hashlib
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, owned_project
from app.api.projects import ensure_idle
from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.database.base import new_id
from app.database.session import get_db, lock
from app.document_processing.extraction import ExtractionError, extract, ocr_available, safe_filename, validate_file
from app.document_processing.storage import get_storage
from app.models import DocumentChunk, DocumentPage, Project, UploadedDocument, User, WorkflowRun
from app.retrieval.chunking import split_text
from app.services.activity import log_activity
from app.services.revisions import invalidate_project
from app.usage_management.trials import require_active_trial
from app.utils.serialize import serialize

router = APIRouter(tags=["Documents"])

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv; charset=utf-8",
    "txt": "text/plain; charset=utf-8",
}


def get_document(db: Session, user: User, document_id: str, writable: bool = False) -> UploadedDocument:
    doc = db.scalar(
        select(UploadedDocument).where(
            UploadedDocument.id == document_id,
            UploadedDocument.owner_id == user.id,
            UploadedDocument.organization_id == user.organization_id,
        )
    )
    if not doc:
        raise not_found("Document")
    if doc.project_id:
        owned_project(db, user, doc.project_id, writable=writable)
    return doc


def process_document(db: Session, doc: UploadedDocument, content: bytes) -> None:
    db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
    db.execute(delete(DocumentPage).where(DocumentPage.document_id == doc.id))
    try:
        result = extract(content, doc.file_type)
    except ExtractionError as exc:
        doc.status = "failed"
        doc.error = str(exc)
        doc.warnings = []
        return
    index = 0
    for page in result.pages:
        db.add(
            DocumentPage(
                document_id=doc.id,
                page_number=page.number,
                label=page.label[:200],
                content=page.content,
                tables=page.tables,
                confidence=page.confidence,
                extraction_method=page.method,
            )
        )
        # Include table content even if a PDF's plain-text extraction omitted part of it.
        text = page.content
        for table in page.tables:
            rendered = "\n".join(" | ".join(row) for row in table)
            if rendered and rendered not in text:
                text += "\n" + rendered
        for chunk in split_text(text):
            db.add(
                DocumentChunk(
                    owner_id=doc.owner_id,
                    organization_id=doc.organization_id,
                    project_id=doc.project_id,
                    document_id=doc.id,
                    source_type=doc.category,
                    source_id=doc.id,
                    chunk_index=index,
                    content=chunk,
                    metadata_json={
                        "title": doc.filename,
                        "page_number": page.number,
                        "label": page.label,
                        "confidence": page.confidence,
                    },
                )
            )
            index += 1
    doc.status = "partial" if any(p.confidence == "low" for p in result.pages) else "extracted"
    doc.error = None
    doc.warnings = result.warnings
    doc.metadata_json = result.metadata


def store_document(
    db: Session,
    user: User,
    project: Project | None,
    filename: str,
    content: bytes,
    kind: str,
    category: str,
) -> UploadedDocument:
    s = get_settings()
    lock(db)
    require_active_trial(db, user)
    digest = hashlib.sha256(content).hexdigest()
    query = select(UploadedDocument).where(
        UploadedDocument.owner_id == user.id,
        UploadedDocument.organization_id == user.organization_id,
    )
    if project:
        ensure_idle(db, project.id)
        query = query.where(UploadedDocument.project_id == project.id)
    else:
        query = query.where(UploadedDocument.project_id.is_(None))
    duplicate = db.scalar(query.where(UploadedDocument.sha256 == digest))
    if duplicate:
        raise AppError(409, "duplicate_document", f"This file was already uploaded as {duplicate.filename}.")
    count = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    if count >= s.max_documents_per_project:
        raise AppError(409, "document_limit", f"A maximum of {s.max_documents_per_project} documents is allowed here.")
    doc_id = new_id()
    key = f"{user.organization_id}/{user.id}/{doc_id}.{kind}"
    storage = get_storage()
    storage.put(key, content)
    try:
        doc = UploadedDocument(
            id=doc_id,
            owner_id=user.id,
            organization_id=user.organization_id,
            project_id=project.id if project else None,
            filename=filename,
            file_type=kind,
            size_bytes=len(content),
            sha256=digest,
            storage_key=key,
            category=category,
            status="processing",
            warnings=[],
            metadata_json={},
        )
        db.add(doc)
        db.flush()
        process_document(db, doc, content)
        if project and project.status != "draft":
            invalidate_project(db, project, "Project documents changed.")
        log_activity(db, user, "document.uploaded", f"Uploaded {filename}.", project)
        db.commit()
        return doc
    except Exception:
        db.rollback()
        storage.delete(key)
        raise


@router.post("/projects/{project_id}/documents", status_code=201)
def upload_project_document(
    project_id: str,
    file: UploadFile = File(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = owned_project(db, user, project_id, writable=True)
    filename, content, kind = read_sync(file)
    return serialize(store_document(db, user, project, filename, content, kind, "project_document"))


def read_sync(file: UploadFile) -> tuple[str, bytes, str]:
    s = get_settings()
    filename = safe_filename(file.filename or "")
    try:
        content = file.file.read(s.max_upload_mb * 1024 * 1024 + 1)
    finally:
        file.file.close()
    return filename, content, validate_file(filename, content)


@router.get("/projects/{project_id}/documents")
def list_project_documents(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    docs = db.scalars(
        select(UploadedDocument)
        .where(
            UploadedDocument.project_id == project_id,
            UploadedDocument.owner_id == user.id,
            UploadedDocument.organization_id == user.organization_id,
        )
        .order_by(UploadedDocument.created_at)
    ).all()
    return {"items": [serialize(d) for d in docs], "ocr_available": ocr_available()}


@router.get("/knowledge/documents")
def list_knowledge(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    docs = db.scalars(
        select(UploadedDocument)
        .where(UploadedDocument.owner_id == user.id, UploadedDocument.organization_id == user.organization_id)
        .order_by(UploadedDocument.created_at.desc())
    ).all()
    return {"items": [serialize(d) for d in docs], "ocr_available": ocr_available()}


@router.post("/knowledge/documents", status_code=201)
def upload_knowledge(
    file: UploadFile = File(...),
    category: str = Form(default="technical_document"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    if category not in ("technical_document", "vendor_documentation"):
        raise AppError(422, "invalid_category", "Choose technical document or vendor documentation.")
    filename, content, kind = read_sync(file)
    return serialize(store_document(db, user, None, filename, content, kind, category))


@router.get("/documents/{document_id}")
def document_detail(document_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    doc = get_document(db, user, document_id)
    pages = db.scalars(
        select(DocumentPage).where(DocumentPage.document_id == doc.id).order_by(DocumentPage.page_number)
    ).all()
    return {**serialize(doc), "pages": [serialize(p) for p in pages]}


@router.get("/documents/{document_id}/status")
def document_status(document_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    doc = get_document(db, user, document_id)
    return {"id": doc.id, "status": doc.status, "error": doc.error, "warnings": doc.warnings}


@router.get("/documents/{document_id}/download")
def download_document(document_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = get_document(db, user, document_id)
    content = get_storage().get(doc.storage_key)
    return Response(
        content=content,
        media_type=MEDIA_TYPES[doc.file_type],
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(doc.filename)}",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/documents/{document_id}/reextract")
def reextract_document(document_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    lock(db)
    doc = get_document(db, user, document_id, writable=True)
    require_active_trial(db, user)
    if doc.project_id:
        ensure_idle(db, doc.project_id)
    process_document(db, doc, get_storage().get(doc.storage_key))
    if doc.project_id:
        project = owned_project(db, user, doc.project_id)
        if project.status != "draft":
            invalidate_project(db, project, "Document content was extracted again.")
    db.commit()
    return serialize(doc)


@router.delete("/documents/{document_id}")
def delete_document(document_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    lock(db)
    doc = get_document(db, user, document_id, writable=True)
    if doc.project_id:
        ensure_idle(db, doc.project_id)
    else:
        active = db.scalar(
            select(WorkflowRun.id).where(
                WorkflowRun.user_id == user.id,
                WorkflowRun.status.in_(("queued", "running", "awaiting_approval")),
            )
        )
        if active:
            raise AppError(409, "workflow_active", "Finish or cancel active workflows before deleting knowledge documents.")
    storage = get_storage()
    key = doc.storage_key
    # Read first so a database failure can restore the stored file.
    try:
        content = storage.get(key)
    except AppError as exc:
        if exc.code != "file_missing":
            raise
        content = None
    project = db.get(Project, doc.project_id) if doc.project_id else None
    if project and project.status != "draft":
        invalidate_project(db, project, "A project document was deleted.")
    log_activity(db, user, "document.deleted", f"Deleted {doc.filename}.", project)
    db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
    db.delete(doc)
    db.flush()
    if content is not None:
        storage.delete(key)
    try:
        db.commit()
    except Exception:
        db.rollback()
        if content is not None:
            storage.put(key, content)
        raise
    return {"message": "Document deleted."}
