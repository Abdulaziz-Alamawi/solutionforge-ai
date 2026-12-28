from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, Boolean, DateTime, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, JSONType, ProjectRecord, Record, fk


class Project(Record, Base):
    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("owner_id", "idempotency_key"),)
    owner_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    name: Mapped[str] = mapped_column(String(200))
    customer_name: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    domain: Mapped[str] = mapped_column(String(80), index=True)
    additional_domains: Mapped[list] = mapped_column(JSONType, default=list)
    objectives: Mapped[list] = mapped_column(JSONType, default=list)
    requirements_text: Mapped[str] = mapped_column(Text, default="")
    constraints: Mapped[list] = mapped_column(JSONType, default=list)
    currency: Mapped[str] = mapped_column(String(16), default="SAR")
    status: Mapped[str] = mapped_column(String(40), default="draft", index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    options: Mapped[dict] = mapped_column(JSONType, default=dict)


class ProjectMember(Record, Base):
    __tablename__ = "project_members"
    __table_args__ = (UniqueConstraint("project_id", "user_id"),)
    project_id: Mapped[str] = fk("projects.id")
    user_id: Mapped[str] = fk("users.id")
    role: Mapped[str] = mapped_column(String(20), default="owner")


class UploadedDocument(Record, Base):
    __tablename__ = "uploaded_documents"
    owner_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True)
    filename: Mapped[str] = mapped_column(String(255))
    file_type: Mapped[str] = mapped_column(String(10))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    storage_key: Mapped[str] = mapped_column(String(500), unique=True)
    category: Mapped[str] = mapped_column(String(40), default="project_document")
    status: Mapped[str] = mapped_column(String(30), default="uploaded", index=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    warnings: Mapped[list] = mapped_column(JSONType, default=list)
    metadata_json: Mapped[dict] = mapped_column(JSONType, default=dict)


class DocumentPage(Record, Base):
    __tablename__ = "document_pages"
    __table_args__ = (UniqueConstraint("document_id", "page_number"),)
    document_id: Mapped[str] = fk("uploaded_documents.id")
    page_number: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text, default="")
    tables: Mapped[list] = mapped_column(JSONType, default=list)
    confidence: Mapped[str] = mapped_column(String(20), default="high")
    extraction_method: Mapped[str] = mapped_column(String(30), default="text")


class DocumentChunk(Record, Base):
    __tablename__ = "document_chunks"
    owner_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True)
    document_id: Mapped[str | None] = fk("uploaded_documents.id", nullable=True)
    source_type: Mapped[str] = mapped_column(String(40), index=True)
    source_id: Mapped[str] = mapped_column(String(100), index=True)
    chunk_index: Mapped[int] = mapped_column(Integer, default=0)
    content: Mapped[str] = mapped_column(Text)
    metadata_json: Mapped[dict] = mapped_column(JSONType, default=dict)
    embedding: Mapped[list | None] = mapped_column(Vector(1536).with_variant(JSON(), "sqlite"), nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)


class WorkflowRun(ProjectRecord, Base):
    __tablename__ = "workflow_runs"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key"),
        Index(
            "uq_workflow_active_project",
            "project_id",
            unique=True,
            postgresql_where=text("status IN ('queued','running','awaiting_approval')"),
            sqlite_where=text("status IN ('queued','running','awaiting_approval')"),
        ),
    )
    user_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    mode: Mapped[str] = mapped_column(String(30), default="full")
    status: Mapped[str] = mapped_column(String(30), default="queued", index=True)
    stage: Mapped[str] = mapped_column(String(60), default="initialization")
    progress: Mapped[int] = mapped_column(Integer, default=0)
    idempotency_key: Mapped[str] = mapped_column(String(100))
    state: Mapped[dict] = mapped_column(JSONType, default=dict)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    elapsed_seconds: Mapped[int] = mapped_column(Integer, default=0)
    execution_count: Mapped[int] = mapped_column(Integer, default=0)


class WorkflowCheckpoint(ProjectRecord, Base):
    __tablename__ = "workflow_checkpoints"
    __table_args__ = (UniqueConstraint("workflow_id", "thread_id", "namespace", "checkpoint_id"),)
    workflow_id: Mapped[str] = fk("workflow_runs.id")
    thread_id: Mapped[str] = mapped_column(String(100), index=True)
    namespace: Mapped[str] = mapped_column(String(200), default="")
    checkpoint_id: Mapped[str] = mapped_column(String(100))
    parent_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)


class AgentDefinition(Record, Base):
    __tablename__ = "agent_definitions"
    key: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    responsibility: Mapped[str] = mapped_column(Text)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    version: Mapped[str] = mapped_column(String(20), default="1")


class AgentExecution(ProjectRecord, Base):
    __tablename__ = "agent_executions"
    workflow_id: Mapped[str] = fk("workflow_runs.id")
    agent: Mapped[str] = mapped_column(String(80), index=True)
    task: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="running", index=True)
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    input_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    output_data: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)


class ExtractedRequirement(ProjectRecord, Base):
    __tablename__ = "extracted_requirements"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    code: Mapped[str] = mapped_column(String(30))
    category: Mapped[str] = mapped_column(String(60))
    priority: Mapped[str] = mapped_column(String(30))
    description: Mapped[str] = mapped_column(Text)
    original_text: Mapped[str] = mapped_column(Text, default="")
    source_refs: Mapped[list] = mapped_column(JSONType, default=list)
    confidence: Mapped[str] = mapped_column(String(20), default="medium")
    origin: Mapped[str] = mapped_column(String(30), default="ai")
    details: Mapped[dict] = mapped_column(JSONType, default=dict)


class BusinessRequirement(ProjectRecord, Base):
    __tablename__ = "business_requirements"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    kind: Mapped[str] = mapped_column(String(40))
    description: Mapped[str] = mapped_column(Text)
    details: Mapped[dict] = mapped_column(JSONType, default=dict)
