import math
import re
from collections import Counter

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.database.session import session_scope
from app.models import DocumentChunk, Project, User
from app.providers import get_ai
from app.retrieval.chunking import split_text
from app.usage_management.budget import UsageContext

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "will", "shall", "must",
    "have", "has", "into", "our", "your", "their", "its", "not", "all", "any", "can", "should",
    "be", "to", "of", "in", "on", "is", "as", "at", "by", "or", "an", "a", "it",
}


def terms(text: str) -> list[str]:
    return [t for t in re.findall(r"\w+", text.lower()) if len(t) > 1 and t not in STOPWORDS]


def lexical_term(term: str) -> str:
    """Match common English singular and plural forms."""
    if not term.isascii() or not term.isalpha():
        return term
    if len(term) > 4 and term.endswith("ies"):
        return term[:-3] + "y"
    if len(term) > 4 and term.endswith(("ches", "shes", "sses", "xes", "zes")):
        return term[:-2]
    if len(term) > 3 and term.endswith("s") and not term.endswith(("ss", "us", "is")):
        return term[:-1]
    return term


def scope_query(project: Project):
    return select(DocumentChunk).where(
        DocumentChunk.owner_id == project.owner_id,
        DocumentChunk.organization_id == project.organization_id,
        or_(DocumentChunk.project_id == project.id, DocumentChunk.project_id.is_(None)),
    )


def scope_user(user: User):
    return select(DocumentChunk).where(
        DocumentChunk.owner_id == user.id,
        DocumentChunk.organization_id == user.organization_id,
    )


def index_text(
    db: Session,
    project: Project,
    *,
    source_type: str,
    source_id: str,
    title: str,
    content: str,
    metadata: dict | None = None,
) -> int:
    db.execute(
        delete(DocumentChunk).where(
            DocumentChunk.project_id == project.id,
            DocumentChunk.source_type == source_type,
            DocumentChunk.source_id == source_id,
        )
    )
    chunks = split_text(content)
    for index, content_chunk in enumerate(chunks):
        db.add(
            DocumentChunk(
                owner_id=project.owner_id,
                organization_id=project.organization_id,
                project_id=project.id,
                source_type=source_type,
                source_id=source_id,
                chunk_index=index,
                content=content_chunk,
                metadata_json={"title": title, **(metadata or {})},
            )
        )
    return len(chunks)


def _embed_pending(ctx: UsageContext, pending: list[tuple[str, str]]) -> int:
    if not pending:
        return 0
    vectors, actual_model = get_ai().embeddings(ctx, [content for _, content in pending])
    with session_scope() as db:
        for (chunk_id, _), vector in zip(pending, vectors):
            chunk = db.get(DocumentChunk, chunk_id)
            if chunk:
                chunk.embedding = vector
                chunk.embedding_model = actual_model
    return len(pending)


def embed_project(ctx: UsageContext) -> int:
    from app.providers.models import choose_model

    model = choose_model("embedding").model
    with session_scope() as db:
        project = db.get(Project, ctx.project_id)
        if not project or project.owner_id != ctx.user_id or project.organization_id != ctx.organization_id:
            from app.core.errors import not_found

            raise not_found("Project")
        chunks = db.scalars(
            scope_query(project).where(
                or_(DocumentChunk.embedding.is_(None), DocumentChunk.embedding_model != model)
            )
        ).all()
        pending = [(c.id, c.content) for c in chunks]
    return _embed_pending(ctx, pending)


def embed_workspace(ctx: UsageContext) -> int:
    from app.providers.models import choose_model

    model = choose_model("embedding").model
    with session_scope() as db:
        user = db.get(User, ctx.user_id)
        if not user or user.organization_id != ctx.organization_id:
            from app.core.errors import not_found

            raise not_found("User")
        chunks = db.scalars(
            scope_user(user).where(
                or_(DocumentChunk.embedding.is_(None), DocumentChunk.embedding_model != model)
            )
        ).all()
        pending = [(c.id, c.content) for c in chunks]
    return _embed_pending(ctx, pending)


def cosine(a, b) -> float:
    if a is None or b is None:
        return 0.0
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) ** 2 for x in a))
    nb = math.sqrt(sum(float(y) ** 2 for y in b))
    return dot / (na * nb) if na and nb else 0.0


def chunk_result(chunk: DocumentChunk, score: float) -> dict:
    meta = chunk.metadata_json or {}
    return {
        "id": f"chunk:{chunk.id}",
        "chunk_id": chunk.id,
        "title": meta.get("title", "Source"),
        "location": meta.get("label", "") or meta.get("url", ""),
        "content": chunk.content,
        "source_type": chunk.source_type,
        "source_id": chunk.source_id,
        "document_id": chunk.document_id,
        "project_id": chunk.project_id,
        "page_number": meta.get("page_number"),
        "url": meta.get("url", ""),
        "score": round(float(score), 4),
    }


def retrieve(
    db: Session,
    project: Project | None,
    query: str,
    *,
    limit: int = 12,
    source_types: list[str] | None = None,
    document_id: str | None = None,
    query_vector: list[float] | None = None,
    embedding_model: str | None = None,
    matching_only: bool = False,
    scope=None,
) -> list[dict]:
    if scope is None:
        if project is None:
            raise ValueError("A project or retrieval scope is required.")
        stmt = scope_query(project)
    else:
        stmt = scope
    if source_types:
        stmt = stmt.where(DocumentChunk.source_type.in_(source_types))
    if document_id:
        stmt = stmt.where(DocumentChunk.document_id == document_id)

    query_terms = {lexical_term(term) for term in terms(query)}
    candidates: dict[str, DocumentChunk] = {}
    vector_scores: dict[str, float] = {}

    if query_vector is not None and db.get_bind().dialect.name == "postgresql":
        distance = DocumentChunk.embedding.cosine_distance(query_vector)
        vector_stmt = stmt.where(
            DocumentChunk.embedding.is_not(None),
            DocumentChunk.embedding_model == embedding_model,
        ).order_by(distance).limit(max(limit * 3, 30))
        for chunk in db.scalars(vector_stmt):
            candidates[chunk.id] = chunk
            vector_scores[chunk.id] = max(0.0, cosine(chunk.embedding, query_vector))
        # Include lexical candidates as well, especially chunks without embeddings.
        lexical_chunks = db.scalars(
            stmt.where(DocumentChunk.embedding.is_(None)).order_by(DocumentChunk.created_at).limit(500)
        ).all()
        for chunk in lexical_chunks:
            candidates[chunk.id] = chunk
        if query_terms:
            # PostgreSQL full-text search adds exact terminology matches.
            from sqlalchemy import text

            safe_terms = [t for t in sorted(set(terms(query)) | query_terms) if re.fullmatch(r"\w+", t)][:30]
            if safe_terms:
                tsquery = " | ".join(safe_terms)
                lexical = stmt.where(
                    text("to_tsvector('simple', document_chunks.content) @@ to_tsquery('simple', :sf_query)")
                ).params(sf_query=tsquery).limit(100)
                for chunk in db.scalars(lexical):
                    candidates[chunk.id] = chunk
    else:
        for chunk in db.scalars(stmt.order_by(DocumentChunk.created_at, DocumentChunk.chunk_index).limit(3000)):
            candidates[chunk.id] = chunk
            if query_vector is not None and chunk.embedding is not None and chunk.embedding_model == embedding_model:
                vector_scores[chunk.id] = max(0.0, cosine(chunk.embedding, query_vector))

    results = []
    for chunk in candidates.values():
        counts = Counter(lexical_term(term) for term in terms(chunk.content))
        if query_terms:
            overlap = sum(1 for term in query_terms if term in counts)
            lexical_score = overlap / len(query_terms)
        else:
            lexical_score = 0.0
        if chunk.id in vector_scores:
            score = 0.75 * vector_scores[chunk.id] + 0.25 * lexical_score
        else:
            score = lexical_score
        if matching_only and lexical_score == 0:
            continue
        results.append(chunk_result(chunk, score))
    results.sort(key=lambda r: (-r["score"], r["title"], r["chunk_id"]))
    return results[:limit]


def evaluate_retrieval(retrieved_ids: list[str], relevant_ids: set[str], k: int = 5) -> dict:
    top = retrieved_ids[:k]
    hits = [item for item in top if item in relevant_ids]
    reciprocal = next((1 / (i + 1) for i, item in enumerate(top) if item in relevant_ids), 0.0)
    return {
        "k": k,
        "precision": len(hits) / len(top) if top else 0.0,
        "recall": len(set(hits)) / len(relevant_ids) if relevant_ids else 0.0,
        "reciprocal_rank": reciprocal,
    }
