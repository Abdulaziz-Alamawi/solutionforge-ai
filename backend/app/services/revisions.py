from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ApprovalHistory, ApprovalRequest, Project, Proposal


def invalidate_project(db: Session, project: Project, reason: str) -> None:
    """Invalidate approvals when the underlying project content changes."""
    proposals = db.scalars(select(Proposal).where(Proposal.project_id == project.id)).all()
    for proposal in proposals:
        if proposal.status in ("approved", "ready", "pending_review"):
            proposal.status = "outdated"
    approvals = db.scalars(
        select(ApprovalRequest).where(
            ApprovalRequest.project_id == project.id,
            ApprovalRequest.kind == "final_proposal",
            ApprovalRequest.status.in_(("pending_review", "approved")),
        )
    ).all()
    for approval in approvals:
        previous = approval.status
        approval.status = "requires_changes"
        db.add(
            ApprovalHistory(
                project_id=project.id,
                approval_id=approval.id,
                user_id=project.owner_id,
                previous_status=previous,
                status="requires_changes",
                comment=reason,
            )
        )
    if project.status in ("completed", "awaiting_approval", "ready"):
        project.status = "requires_review"
