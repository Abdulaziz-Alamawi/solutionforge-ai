import threading
from collections.abc import Callable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.registry import normalize_proposal_sections
from app.database.session import session_scope
from app.models import (
    ArchitectureComponent,
    BOMItem,
    BusinessRequirement,
    CostEstimate,
    ExtractedRequirement,
    ImplementationPlan,
    ProductRecommendation,
    ProjectMilestone,
    Proposal,
    ProposalVersion,
    QAEvaluation,
    ResearchSource,
    SolutionArchitecture,
    WorkflowRun,
)
from app.services.architecture import generate_diagrams
from app.services.costs import calculate_bom
from app.utils.serialize import serialize
from app.workflows.state import WorkflowState

_locks: dict[str, threading.RLock] = {}
_guard = threading.Lock()


def workflow_lock(workflow_id: str) -> threading.RLock:
    with _guard:
        return _locks.setdefault(workflow_id, threading.RLock())


def load_state(workflow_id: str) -> WorkflowState:
    with session_scope() as db:
        run = db.get(WorkflowRun, workflow_id)
        if run is None:
            raise RuntimeError("Workflow does not exist.")
        return WorkflowState.model_validate(run.state)


def update_state(workflow_id: str, change: Callable[[WorkflowState], None]) -> WorkflowState:
    with workflow_lock(workflow_id):
        with session_scope() as db:
            run = db.scalar(select(WorkflowRun).where(WorkflowRun.id == workflow_id).with_for_update())
            if run is None:
                raise RuntimeError("Workflow does not exist.")
            state = WorkflowState.model_validate(run.state)
            change(state)
            run.state = state.model_dump(mode="json")
            return state


def bom_dict(row: BOMItem) -> dict:
    return serialize(row, exclude={"id", "created_at", "updated_at", "project_id"})


def saved_commercial(db: Session, project_id: str) -> tuple[float, float]:
    estimate = db.scalar(
        select(CostEstimate).where(CostEstimate.project_id == project_id).order_by(CostEstimate.created_at.desc())
    )
    data = estimate.data if estimate else {}
    return float(data.get("discount_percent") or 0), float(data.get("vat_percent") or 0)


def save_bom(
    db: Session,
    project_id: str,
    items: list[dict],
    currency: str,
    workflow_id: str | None,
    discount_percent=None,
    vat_percent=None,
) -> dict:
    from app.services.costs import apply_commercial

    saved_discount, saved_vat = saved_commercial(db, project_id)
    calculated = calculate_bom(items, currency)
    apply_commercial(
        calculated["summary"],
        saved_discount if discount_percent is None else discount_percent,
        saved_vat if vat_percent is None else vat_percent,
    )
    db.execute(delete(BOMItem).where(BOMItem.project_id == project_id))
    allowed = set(BOMItem.__table__.columns.keys()) - {"id", "created_at", "updated_at", "project_id"}
    for item in calculated["items"]:
        db.add(BOMItem(project_id=project_id, **{k: v for k, v in item.items() if k in allowed}))
    db.execute(delete(CostEstimate).where(CostEstimate.project_id == project_id))
    db.add(CostEstimate(project_id=project_id, workflow_id=workflow_id, data=calculated["summary"]))
    db.flush()
    return calculated


def save_architecture(db: Session, project_id: str, data: dict, workflow_id: str | None) -> SolutionArchitecture:
    diagrams = generate_diagrams(data)
    previous = db.scalar(
        select(SolutionArchitecture)
        .where(SolutionArchitecture.project_id == project_id)
        .order_by(SolutionArchitecture.version.desc())
        .limit(1)
    )
    architecture = SolutionArchitecture(
        project_id=project_id,
        workflow_id=workflow_id,
        version=(previous.version + 1 if previous else 1),
        data=data,
        diagrams=diagrams,
    )
    db.add(architecture)
    db.flush()
    for component in data["components"]:
        db.add(
            ArchitectureComponent(
                project_id=project_id,
                architecture_id=architecture.id,
                key=component["key"][:80],
                name=component["name"][:300],
                kind=component["kind"],
                layer=component["layer"][:100],
                description=component["description"],
            )
        )
    return architecture


def persist_result(workflow_id: str, agent: str, result: dict) -> None:
    """Project an agent result into the normalized deliverable tables."""
    state = load_state(workflow_id)
    pid = state.project_id
    with session_scope() as db:
        if agent == "rfp_analyst":
            db.execute(delete(ExtractedRequirement).where(ExtractedRequirement.project_id == pid))
            sources = {s["id"]: s for s in state.research_sources}
            for req in result["requirements"]:
                refs = [
                    {
                        "id": sid,
                        "title": sources[sid]["title"],
                        "location": sources[sid].get("location", ""),
                    }
                    for sid in req["source_ids"]
                    if sid in sources
                ]
                db.add(
                    ExtractedRequirement(
                        project_id=pid,
                        workflow_id=workflow_id,
                        code=req["code"][:30],
                        category=req["category"],
                        priority=req["priority"],
                        description=req["description"],
                        original_text=req["original_text"],
                        source_refs=refs,
                        confidence=req["confidence"],
                        origin="ai",
                        details={"grounded": req.get("_grounded", True)},
                    )
                )
        elif agent == "business_analyst":
            db.execute(delete(BusinessRequirement).where(BusinessRequirement.project_id == pid))
            for kind, values in result.items():
                for value in values:
                    db.add(BusinessRequirement(project_id=pid, workflow_id=workflow_id, kind=kind, description=value))
        elif agent == "product_research":
            db.execute(delete(ProductRecommendation).where(ProductRecommendation.project_id == pid))
            for product in result["products"]:
                db.add(
                    ProductRecommendation(
                        project_id=pid,
                        workflow_id=workflow_id,
                        product_name=product["product_name"][:300],
                        vendor=product["vendor"][:300],
                        verification_status=product["verification_status"],
                        data=product,
                    )
                )
        elif agent == "solution_architect":
            save_architecture(db, pid, result, workflow_id)
        elif agent == "cost_estimation":
            save_bom(db, pid, state.bom, state.currency, workflow_id)
        elif agent == "project_planning":
            db.execute(delete(ImplementationPlan).where(ImplementationPlan.project_id == pid))
            plan = ImplementationPlan(project_id=pid, workflow_id=workflow_id, data=result)
            db.add(plan)
            db.flush()
            for milestone in result["milestones"]:
                db.add(
                    ProjectMilestone(
                        project_id=pid,
                        plan_id=plan.id,
                        name=milestone["name"][:300],
                        week=milestone["week"],
                        description=milestone["description"],
                    )
                )
        elif agent == "proposal_writer":
            proposal = db.scalar(select(Proposal).where(Proposal.project_id == pid).order_by(Proposal.created_at.desc()))
            if proposal:
                proposal.current_version += 1
                proposal.title = result["title"][:300]
                proposal.workflow_id = workflow_id
                proposal.status = "draft"
            else:
                proposal = Proposal(
                    project_id=pid,
                    workflow_id=workflow_id,
                    title=result["title"][:300],
                    status="draft",
                    current_version=1,
                )
                db.add(proposal)
                db.flush()
            db.add(
                ProposalVersion(
                    project_id=pid,
                    proposal_id=proposal.id,
                    version=proposal.current_version,
                    change_note="Generated by Proposal Writer",
                    sections=normalize_proposal_sections(result["sections"]),
                    settings={"include_diagrams": True, "prepared_by": ""},
                )
            )
        elif agent == "quality_assurance":
            for evaluation in result["evaluations"]:
                db.add(
                    QAEvaluation(
                        project_id=pid,
                        workflow_id=workflow_id,
                        kind="qa",
                        revision=state.revision,
                        dimension=evaluation["dimension"],
                        score=evaluation["score"],
                        severity=evaluation["severity"],
                        findings=evaluation["findings"],
                        evidence=evaluation["evidence"],
                        recommended_correction=evaluation["recommended_correction"],
                        passed=evaluation.get("passed", False),
                    )
                )


def save_research_sources(workflow_id: str, sources: list[dict]) -> None:
    from datetime import datetime

    state = load_state(workflow_id)
    with session_scope() as db:
        db.execute(delete(ResearchSource).where(ResearchSource.project_id == state.project_id))
        for source in sources:
            accessed = source.get("accessed_at")
            db.add(
                ResearchSource(
                    project_id=state.project_id,
                    workflow_id=workflow_id,
                    title=str(source.get("title", ""))[:500],
                    url=source.get("url", ""),
                    publisher=str(source.get("publisher", ""))[:300],
                    published_at=str(source["published_at"])[:100] if source.get("published_at") else None,
                    accessed_at=datetime.fromisoformat(accessed) if accessed else None,
                    source_type=source.get("source_type", "other_web"),
                    content=source.get("content", ""),
                    inspected=bool(source.get("inspected", False)),
                    metadata_json={"reference": source["id"], "location": source.get("location", "")},
                )
            )
