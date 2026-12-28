import re

from fastapi import APIRouter, Depends, Response
from pydantic import EmailStr, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.registry import PROPOSAL_SECTIONS, normalize_proposal_sections
from app.agents.schemas import ArchitectureOutput, PlanOutput, ProposalSection
from app.api.deps import current_user, owned_project
from app.api.projects import ensure_idle
from app.core.errors import AppError, not_found
from app.database.session import get_db, lock
from app.exports.render import load_export, render_pdf
from app.models import (
    ApprovalRequest,
    ExtractedRequirement,
    ImplementationPlan,
    ProductRecommendation,
    Proposal,
    ProposalVersion,
    QAEvaluation,
    ResearchSource,
    SolutionArchitecture,
    User,
    WorkflowRun,
)
from app.schemas.auth import StrictModel
from app.services.activity import log_activity
from app.services.architecture import generate_diagrams
from app.services.costs import BOMInput, apply_commercial, calculate_bom
from app.services.mail import mail_configured, send_mail
from app.services.revisions import invalidate_project
from app.usage_management.trials import require_active_trial
from app.utils.serialize import serialize
from app.workflows.persistence import bom_dict, save_architecture, save_bom, saved_commercial

router = APIRouter(tags=["Deliverables"])


def latest(db: Session, model, project_id: str):
    return db.scalar(
        select(model).where(model.project_id == project_id).order_by(model.created_at.desc()).limit(1)
    )


def editable(db: Session, user: User, project_id: str):
    lock(db)
    project = owned_project(db, user, project_id, writable=True)
    require_active_trial(db, user)
    ensure_idle(db, project.id)
    return project


def sync_workflow(db: Session, project_id: str, **changes) -> None:
    run = latest(db, WorkflowRun, project_id)
    if run:
        state = dict(run.state)
        state.update(changes)
        if "architecture" in changes:
            results = dict(state.get("agent_results", {}))
            results["solution_architect"] = changes["architecture"]
            state["agent_results"] = results
        if "implementation_plan" in changes:
            results = dict(state.get("agent_results", {}))
            results["project_planning"] = changes["implementation_plan"]
            state["agent_results"] = results
        if "proposal_draft" in changes:
            results = dict(state.get("agent_results", {}))
            results["proposal_writer"] = changes["proposal_draft"]
            state["agent_results"] = results
        run.state = state


@router.get("/projects/{project_id}/requirements")
def requirements(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    from app.models import BusinessRequirement

    rows = db.scalars(
        select(ExtractedRequirement)
        .where(ExtractedRequirement.project_id == project_id)
        .order_by(ExtractedRequirement.code)
    ).all()
    business = db.scalars(
        select(BusinessRequirement)
        .where(BusinessRequirement.project_id == project_id)
        .order_by(BusinessRequirement.created_at)
    ).all()
    return {"items": [serialize(r) for r in rows], "business": [serialize(b) for b in business]}


class RequirementUpdate(StrictModel):
    description: str = Field(min_length=1, max_length=5000)
    priority: str = Field(pattern=r"^(mandatory|optional|unspecified)$")


@router.patch("/projects/{project_id}/requirements/{requirement_id}")
def update_requirement(
    project_id: str,
    requirement_id: str,
    body: RequirementUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = editable(db, user, project_id)
    row = db.get(ExtractedRequirement, requirement_id)
    if not row or row.project_id != project.id:
        raise not_found("Requirement")
    row.description = body.description
    row.priority = body.priority
    row.origin = "user_edited"
    run = latest(db, WorkflowRun, project.id)
    if run:
        state = dict(run.state)
        results = dict(state.get("agent_results", {}))
        rfp = dict(results.get("rfp_analyst", {}))
        reqs = []
        for req in rfp.get("requirements", []):
            if req["code"] == row.code:
                req = {**req, "description": body.description, "priority": body.priority}
            reqs.append(req)
        if rfp:
            rfp["requirements"] = reqs
            results["rfp_analyst"] = rfp
        state.update(agent_results=results, extracted_requirements=reqs)
        run.state = state
    invalidate_project(db, project, "A requirement was edited.")
    log_activity(db, user, "requirement.updated", f"Updated requirement {row.code}.", project)
    db.commit()
    return serialize(row)


@router.get("/projects/{project_id}/architecture")
def architecture(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    row = latest(db, SolutionArchitecture, project_id)
    return {"architecture": serialize(row) if row else None}


@router.put("/projects/{project_id}/architecture")
def update_architecture(
    project_id: str,
    body: ArchitectureOutput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = editable(db, user, project_id)
    data = body.model_dump(mode="json")
    try:
        generate_diagrams(data)
        if not data["components"]:
            raise ValueError("The architecture must contain at least one component.")
    except ValueError as exc:
        raise AppError(422, "invalid_architecture", str(exc)) from exc
    run = latest(db, WorkflowRun, project.id)
    row = save_architecture(db, project.id, data, run.id if run else None)
    sync_workflow(db, project.id, architecture=data)
    invalidate_project(db, project, "Architecture was edited.")
    log_activity(db, user, "architecture.updated", "Updated solution architecture.", project)
    db.commit()
    return {"architecture": serialize(row)}


@router.post("/projects/{project_id}/architecture/regenerate")
def regenerate_diagrams(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    project = editable(db, user, project_id)
    row = latest(db, SolutionArchitecture, project.id)
    if not row:
        raise not_found("Architecture")
    row.diagrams = generate_diagrams(row.data)
    db.commit()
    return {"architecture": serialize(row)}


@router.get("/projects/{project_id}/architecture/diagrams/{kind}")
def export_diagram(
    project_id: str,
    kind: str,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    owned_project(db, user, project_id)
    row = latest(db, SolutionArchitecture, project_id)
    if not row or kind not in row.diagrams:
        raise not_found("Diagram")
    diagram = row.diagrams[kind]
    if not diagram.get("available"):
        raise not_found("Diagram")
    return Response(
        content=diagram["mermaid"],
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{kind}-architecture.mmd"'},
    )


@router.get("/projects/{project_id}/products")
def products(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    rows = db.scalars(
        select(ProductRecommendation)
        .where(ProductRecommendation.project_id == project_id)
        .order_by(ProductRecommendation.created_at)
    ).all()
    sources = db.scalars(
        select(ResearchSource)
        .where(ResearchSource.project_id == project_id)
        .order_by(ResearchSource.created_at)
    ).all()
    run = latest(db, WorkflowRun, project_id)
    return {
        "items": [{**serialize(r), "selected": bool((r.data or {}).get("selected"))} for r in rows],
        "sources": [serialize(s) for s in sources],
        "limitations": (run.state or {}).get("research_limitations", []) if run else [],
    }


class ProductSelectRequest(StrictModel):
    product_ids: list[str] = Field(default_factory=list, max_length=50)


def apply_selected_products(db: Session, project, selected: list[ProductRecommendation]) -> None:
    from app.models import BOMItem

    rows = db.scalars(select(BOMItem).where(BOMItem.project_id == project.id).order_by(BOMItem.item_number)).all()
    items = [bom_dict(row) for row in rows]
    for product in selected:
        specifications = (product.data or {}).get("specifications") or []
        specs = "; ".join(
            f"{spec.get('name')}: {spec.get('value')}"
            for spec in specifications
            if spec.get("name")
        )
        sku = next(
            (
                str(spec.get("value") or "")[:120]
                for spec in specifications
                if spec.get("name") and re.search(r"sku|part", str(spec.get("name")), re.I)
            ),
            str((product.data or {}).get("sku") or "")[:120],
        )
        category = str((product.data or {}).get("category") or "")
        match = next(
            (
                item for item in items
                if (category and item.get("category", "").lower() == category.lower())
                or (item.get("product") or "").lower() == product.product_name.lower()
            ),
            None,
        )
        if match:
            match["vendor"] = product.vendor
            match["product"] = product.product_name
            if sku and not match.get("sku"):
                match["sku"] = sku
            if specs:
                match["technical_specifications"] = specs
            if product.data.get("reason") and not match.get("description"):
                match["description"] = product.data["reason"]
        else:
            items.append({
                "category": category or "Hardware",
                "vendor": product.vendor,
                "product": product.product_name,
                "sku": sku,
                "description": (product.data or {}).get("reason") or product.product_name,
                "technical_specifications": specs,
                "quantity": 1,
                "unit": "unit",
                "unit_price": None,
                "currency": project.currency.split(",")[0],
                "price_source": "",
                "price_status": "unavailable",
                "cost_type": "one_time",
                "expense_type": "CAPEX",
                "recurrence": "none",
                "is_implementation": False,
                "optional": False,
                "assumptions": "Added from the chosen product research option.",
                "notes": "",
            })
    if items:
        run = latest(db, WorkflowRun, project.id)
        save_bom(db, project.id, items, project.currency, run.id if run else None)
        sync_workflow(db, project.id, bom=items)


@router.put("/projects/{project_id}/products/selection")
def select_products(
    project_id: str,
    body: ProductSelectRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = editable(db, user, project_id)
    rows = db.scalars(
        select(ProductRecommendation).where(ProductRecommendation.project_id == project.id)
    ).all()
    known = {row.id for row in rows}
    chosen = [product_id for product_id in body.product_ids if product_id in known]
    selected = []
    for row in rows:
        data = dict(row.data or {})
        data["selected"] = row.id in chosen
        row.data = data
        if data["selected"]:
            selected.append(row)
    apply_selected_products(db, project, selected)
    log_activity(db, user, "products.selected", "Updated chosen products for this case.", project)
    db.commit()
    return products(project_id, user, db)


@router.get("/projects/{project_id}/bom")
def get_bom(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    project = owned_project(db, user, project_id)
    from app.models import BOMItem
    from app.workflows.persistence import bom_dict

    rows = db.scalars(select(BOMItem).where(BOMItem.project_id == project.id).order_by(BOMItem.item_number)).all()
    result = calculate_bom([bom_dict(r) for r in rows], project.currency)
    discount, vat = saved_commercial(db, project.id)
    apply_commercial(result["summary"], discount, vat)
    return result


class BOMUpdate(StrictModel):
    items: list[BOMInput] = Field(max_length=500)
    discount_percent: float | None = Field(default=None, ge=0, le=100)
    vat_percent: float | None = Field(default=None, ge=0, le=100)


@router.put("/projects/{project_id}/bom")
def update_bom(
    project_id: str,
    body: BOMUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = editable(db, user, project_id)
    items = []
    for index, entry in enumerate(body.items, 1):
        item = entry.model_dump(mode="json")
        if item["price_status"] == "verified":
            # A user can record a confirmed price, but the server cannot independently verify it.
            # Preserve an existing verified price only when the same item is unchanged.
            raise_needed = True
            from app.models import BOMItem

            existing = db.scalars(select(BOMItem).where(BOMItem.project_id == project.id)).all()
            for old in existing:
                if (
                    old.price_status == "verified"
                    and old.product == item["product"]
                    and old.vendor == item["vendor"]
                    and old.currency == item["currency"]
                    and old.price_source == item["price_source"]
                    and old.unit_price is not None
                    and item["unit_price"] is not None
                    and float(old.unit_price) == float(item["unit_price"])
                ):
                    raise_needed = False
                    break
            if raise_needed:
                raise AppError(
                    422,
                    "unverified_price",
                    f"Item {index}: use 'user provided' for a price you entered. "
                    "The application cannot independently verify a manually entered price.",
                )
        if item["unit_price"] is None:
            item["price_status"] = "unavailable"
        elif item["price_status"] == "unavailable":
            raise AppError(422, "inconsistent_price", f"Item {index}: select a price status or clear the price.")
        items.append(item)
    run = latest(db, WorkflowRun, project.id)
    result = save_bom(
        db,
        project.id,
        items,
        project.currency,
        run.id if run else None,
        discount_percent=body.discount_percent,
        vat_percent=body.vat_percent,
    )
    sync_workflow(db, project.id, bom=result["items"], cost_estimates=result["summary"])
    invalidate_project(db, project, "Bill of materials was edited.")
    log_activity(db, user, "bom.updated", "Updated bill of materials.", project)
    db.commit()
    return result


@router.get("/projects/{project_id}/plan")
def plan(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    row = latest(db, ImplementationPlan, project_id)
    return {"plan": serialize(row) if row else None}


@router.put("/projects/{project_id}/plan")
def update_plan(
    project_id: str,
    body: PlanOutput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    from app.agents.registry import _validate_plan
    from app.models import ProjectMilestone

    project = editable(db, user, project_id)
    try:
        _validate_plan(body, None)
    except ValueError as exc:
        raise AppError(422, "invalid_plan", str(exc)) from exc
    run = latest(db, WorkflowRun, project.id)
    db.execute(delete(ImplementationPlan).where(ImplementationPlan.project_id == project.id))
    data = body.model_dump(mode="json")
    row = ImplementationPlan(project_id=project.id, workflow_id=run.id if run else None, data=data)
    db.add(row)
    db.flush()
    for milestone in body.milestones:
        db.add(ProjectMilestone(project_id=project.id, plan_id=row.id, **milestone.model_dump()))
    sync_workflow(db, project.id, implementation_plan=data)
    invalidate_project(db, project, "Implementation plan was edited.")
    db.commit()
    return {"plan": serialize(row)}


class ProposalSendRequest(StrictModel):
    to: EmailStr
    message: str = Field(default="", max_length=4000)


@router.get("/projects/{project_id}/proposals")
def proposals(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    proposal = latest(db, Proposal, project_id)
    if not proposal:
        return {"proposal": None, "current": None, "versions": []}
    versions = db.scalars(
        select(ProposalVersion)
        .where(ProposalVersion.proposal_id == proposal.id)
        .order_by(ProposalVersion.version.desc())
    ).all()
    current = next((v for v in versions if v.version == proposal.current_version), None)
    current_data = serialize(current) if current else None
    if current_data:
        current_data["sections"] = normalize_proposal_sections(current_data.get("sections"))
    return {
        "proposal": serialize(proposal),
        "current": current_data,
        "versions": [
            {"id": v.id, "version": v.version, "change_note": v.change_note, "created_at": v.created_at.isoformat()}
            for v in versions
        ],
    }


@router.get("/projects/{project_id}/proposals/send-status")
def proposal_send_status(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    proposal = latest(db, Proposal, project_id)
    return {
        "email_configured": mail_configured(),
        "proposal_ready": proposal is not None,
        "download_available": proposal is not None,
    }


@router.post("/projects/{project_id}/proposals/send")
def send_proposal(
    project_id: str,
    body: ProposalSendRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = owned_project(db, user, project_id)
    proposal = latest(db, Proposal, project_id)
    if not proposal:
        raise not_found("Proposal")
    if not mail_configured():
        return {
            "sent": False,
            "email_configured": False,
            "download_available": True,
            "message": "Email is not set up. Download the proposal and send it from your own email.",
        }
    data = load_export(db, project, require_proposal=True)
    pdf = render_pdf(data)
    note = body.message.strip() or f"Please find the proposal for {project.name} attached."
    sent = send_mail(
        str(body.to),
        f"Proposal: {proposal.title}",
        note,
        attachments=[(f"solutionforge-{project.id[:8]}.pdf", pdf, "application/pdf")],
    )
    if not sent:
        raise AppError(502, "email_delivery_failed", "The proposal email could not be sent. Download the proposal and send it from your own email.")
    log_activity(db, user, "proposal.sent", f"Sent the proposal for {project.name}.", project)
    db.commit()
    return {
        "sent": True,
        "email_configured": True,
        "download_available": True,
        "message": "Proposal sent.",
    }


@router.get("/projects/{project_id}/proposals/versions/{version}")
def proposal_version(
    project_id: str,
    version: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    owned_project(db, user, project_id)
    proposal = latest(db, Proposal, project_id)
    if not proposal:
        raise not_found("Proposal")
    row = db.scalar(
        select(ProposalVersion).where(
            ProposalVersion.proposal_id == proposal.id,
            ProposalVersion.version == version,
        )
    )
    if not row:
        raise not_found("Proposal version")
    data = serialize(row)
    data["sections"] = normalize_proposal_sections(data.get("sections"))
    return data


class ProposalSettings(StrictModel):
    include_diagrams: bool = True
    prepared_by: str = Field(default="", max_length=200)
    customer_name: str = Field(default="", max_length=200)
    customer_id: str = Field(default="", max_length=80)
    customer_contact: str = Field(default="", max_length=200)
    customer_email: str = Field(default="", max_length=200)
    customer_phone: str = Field(default="", max_length=80)
    rfp_reference: str = Field(default="", max_length=120)
    proposal_reference: str = Field(default="", max_length=120)
    proposal_date: str = Field(default="", max_length=40)
    validity: str = Field(default="", max_length=120)
    commercial_terms: str = Field(default="", max_length=4000)


class ProposalUpdate(StrictModel):
    title: str = Field(min_length=1, max_length=300)
    sections: list[ProposalSection] = Field(min_length=11, max_length=11)
    settings: ProposalSettings = Field(default_factory=ProposalSettings)
    base_version: int = Field(ge=1)
    change_note: str = Field(default="Edited by user", max_length=500)

    @field_validator("sections")
    @classmethod
    def valid_sections(cls, sections):
        ordered = sorted(sections, key=lambda s: s.number)
        for index, section in enumerate(ordered):
            if section.number != index + 1 or section.title != PROPOSAL_SECTIONS[index]:
                raise ValueError("Keep the 11 standard proposal sections in their original order.")
            if len(section.content) > 50000:
                raise ValueError("A proposal section is too long.")
        return ordered


@router.put("/projects/{project_id}/proposals")
def update_proposal(
    project_id: str,
    body: ProposalUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    project = owned_project(db, user, project_id, writable=True)
    require_active_trial(db, user)
    run = latest(db, WorkflowRun, project.id)
    final_review = bool(run and run.status == "awaiting_approval" and run.stage == "final_review")
    if not final_review:
        ensure_idle(db, project.id)
    proposal = latest(db, Proposal, project.id)
    if not proposal:
        raise not_found("Proposal")
    if proposal.current_version != body.base_version:
        raise AppError(409, "version_conflict", "The proposal was changed by another request. Reload it before saving.")
    proposal.current_version += 1
    proposal.title = body.title
    if body.settings.customer_name.strip():
        project.customer_name = body.settings.customer_name.strip()
    sections = [s.model_dump() for s in body.sections]
    db.add(
        ProposalVersion(
            project_id=project.id,
            proposal_id=proposal.id,
            version=proposal.current_version,
            created_by=user.id,
            change_note=body.change_note,
            sections=sections,
            settings=body.settings.model_dump(),
        )
    )
    draft = {"title": body.title, "sections": sections}
    sync_workflow(db, project.id, proposal_draft=draft)
    invalidate_project(db, project, "Proposal was edited.")
    # Any edit requires a fresh review. Create a new approval only after deterministic validation.
    validation = None
    if run:
        from app.evaluation.rules import validate_deliverables
        from app.usage_management.platform import get_platform
        from app.workflows.state import WorkflowState

        db.flush()
        state = WorkflowState.model_validate(run.state)
        validation = validate_deliverables(state, get_platform(db).qa_min_score)
        state.validation_results = validation
        run.state = state.model_dump(mode="json")
        db.add(
            QAEvaluation(
                project_id=project.id,
                workflow_id=run.id,
                kind="validation",
                revision=state.revision,
                dimension="final_validation",
                score=round(100 * sum(c["passed"] for c in validation["checks"]) / len(validation["checks"]), 2),
                severity="none" if validation["passed"] else "critical",
                findings=validation["issues"],
                evidence=[f"Validated proposal version {proposal.current_version}."],
                recommended_correction="" if validation["passed"] else "Correct the validation issues.",
                passed=validation["passed"],
            )
        )
        if validation["passed"] and final_review:
            proposal.status = "pending_review"
            project.status = "awaiting_approval"
            db.add(
                ApprovalRequest(
                    project_id=project.id,
                    workflow_id=run.id,
                    kind="final_proposal",
                    title="Approve edited proposal",
                    description=f"Review proposal version {proposal.current_version}.",
                    data={"proposal": draft, "version": proposal.current_version},
                )
            )
        elif final_review:
            # Keep the workflow waiting so the user can correct the proposal.
            project.status = "requires_review"
    log_activity(db, user, "proposal.updated", f"Saved proposal version {proposal.current_version}.", project)
    db.commit()
    return {"message": "Proposal saved.", "version": proposal.current_version, "validation": validation}
