from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, JSONType, ProjectRecord, Record, fk


class ResearchSource(ProjectRecord, Base):
    __tablename__ = "research_sources"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    title: Mapped[str] = mapped_column(String(500))
    url: Mapped[str] = mapped_column(Text, default="")
    publisher: Mapped[str] = mapped_column(String(300), default="")
    published_at: Mapped[str | None] = mapped_column(String(100), nullable=True)
    accessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    source_type: Mapped[str] = mapped_column(String(40))
    content: Mapped[str] = mapped_column(Text, default="")
    inspected: Mapped[bool] = mapped_column(Boolean, default=False)
    metadata_json: Mapped[dict] = mapped_column(JSONType, default=dict)


class ResearchCache(Record, Base):
    __tablename__ = "research_cache"
    __table_args__ = (UniqueConstraint("organization_id", "owner_id", "cache_key"),)
    organization_id: Mapped[str] = fk("organizations.id")
    owner_id: Mapped[str] = fk("users.id")
    cache_key: Mapped[str] = mapped_column(String(64))
    data: Mapped[dict] = mapped_column(JSONType, default=dict)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ProductRecommendation(ProjectRecord, Base):
    __tablename__ = "product_recommendations"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    product_name: Mapped[str] = mapped_column(String(300))
    vendor: Mapped[str] = mapped_column(String(300))
    verification_status: Mapped[str] = mapped_column(String(40), default="unverified")
    data: Mapped[dict] = mapped_column(JSONType, default=dict)


class SolutionArchitecture(ProjectRecord, Base):
    __tablename__ = "solution_architectures"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)
    diagrams: Mapped[dict] = mapped_column(JSONType, default=dict)


class ArchitectureComponent(ProjectRecord, Base):
    __tablename__ = "architecture_components"
    __table_args__ = (UniqueConstraint("architecture_id", "key"),)
    architecture_id: Mapped[str] = fk("solution_architectures.id")
    key: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(60))
    layer: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="")


class BOMItem(ProjectRecord, Base):
    __tablename__ = "bom_items"
    item_number: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(100), default="")
    vendor: Mapped[str] = mapped_column(String(300), default="")
    product: Mapped[str] = mapped_column(String(300), default="")
    sku: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    technical_specifications: Mapped[str] = mapped_column(Text, default="")
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    unit: Mapped[str] = mapped_column(String(40), default="unit")
    unit_price: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    extended_price: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    price_source: Mapped[str] = mapped_column(Text, default="")
    price_status: Mapped[str] = mapped_column(String(40), default="unavailable")
    cost_type: Mapped[str] = mapped_column(String(20), default="one_time")
    expense_type: Mapped[str] = mapped_column(String(20), default="CAPEX")
    recurrence: Mapped[str] = mapped_column(String(20), default="none")
    is_implementation: Mapped[bool] = mapped_column(Boolean, default=False)
    optional: Mapped[bool] = mapped_column(Boolean, default=False)
    assumptions: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")


class CostEstimate(ProjectRecord, Base):
    __tablename__ = "cost_estimates"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)


class ImplementationPlan(ProjectRecord, Base):
    __tablename__ = "implementation_plans"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)


class ProjectMilestone(ProjectRecord, Base):
    __tablename__ = "project_milestones"
    plan_id: Mapped[str] = fk("implementation_plans.id")
    name: Mapped[str] = mapped_column(String(300))
    week: Mapped[int] = mapped_column(Integer, default=0)
    description: Mapped[str] = mapped_column(Text, default="")


class Proposal(ProjectRecord, Base):
    __tablename__ = "proposals"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(30), default="draft")
    current_version: Mapped[int] = mapped_column(Integer, default=1)


class ProposalVersion(ProjectRecord, Base):
    __tablename__ = "proposal_versions"
    __table_args__ = (UniqueConstraint("proposal_id", "version"),)
    proposal_id: Mapped[str] = fk("proposals.id")
    version: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[str | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    change_note: Mapped[str] = mapped_column(String(500), default="")
    sections: Mapped[list] = mapped_column(JSONType, default=list)
    settings: Mapped[dict] = mapped_column(JSONType, default=dict)


class QAEvaluation(ProjectRecord, Base):
    __tablename__ = "qa_evaluations"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    kind: Mapped[str] = mapped_column(String(30), default="qa")
    revision: Mapped[int] = mapped_column(Integer, default=0)
    dimension: Mapped[str] = mapped_column(String(100))
    score: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    severity: Mapped[str] = mapped_column(String(20))
    findings: Mapped[list] = mapped_column(JSONType, default=list)
    evidence: Mapped[list] = mapped_column(JSONType, default=list)
    recommended_correction: Mapped[str] = mapped_column(Text, default="")
    passed: Mapped[bool] = mapped_column(Boolean, default=False)


class ApprovalRequest(ProjectRecord, Base):
    __tablename__ = "approval_requests"
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True)
    kind: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(30), default="pending_review", index=True)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)


class ApprovalHistory(ProjectRecord, Base):
    __tablename__ = "approval_history"
    approval_id: Mapped[str] = fk("approval_requests.id")
    user_id: Mapped[str] = fk("users.id")
    previous_status: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(30))
    comment: Mapped[str] = mapped_column(Text, default="")
