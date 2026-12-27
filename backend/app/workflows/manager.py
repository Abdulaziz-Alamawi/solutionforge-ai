import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.logging import redact
from app.database.base import utcnow
from app.database.session import lock, session_scope
from app.models import AgentDefinition, AgentExecution, ApprovalRequest, Project, Proposal, WorkflowRun
from app.services.activity import log_activity, notify, record_error
from app.workflows.engine import WorkflowEngine
from app.workflows.persistence import load_state

logger = logging.getLogger(__name__)


class WorkflowManager:
    def __init__(self):
        self.executor: ThreadPoolExecutor | None = None
        self.futures: dict[str, Future] = {}
        self.mutex = threading.RLock()

    def start(self) -> None:
        with self.mutex:
            if self.executor is None:
                self.executor = ThreadPoolExecutor(
                    max_workers=get_settings().max_concurrent_workflows,
                    thread_name_prefix="solutionforge-workflow",
                )
            with session_scope() as db:
                from app.agents.registry import REGISTRY

                existing = {d.key: d for d in db.scalars(select(AgentDefinition))}
                for key, spec in REGISTRY.items():
                    if key not in existing:
                        db.add(AgentDefinition(key=key, name=spec.name, responsibility=spec.responsibility))
                interrupted = db.scalars(
                    select(WorkflowRun).where(WorkflowRun.status.in_(("running", "queued")))
                ).all()
                for run in interrupted:
                    run.status = "interrupted"
                    run.error = "The server stopped before this workflow finished. Resume the workflow to continue."
                    run.error_code = "interrupted"
                    project = db.get(Project, run.project_id)
                    if project:
                        project.status = "interrupted"
                    for execution in db.scalars(
                        select(AgentExecution).where(
                            AgentExecution.workflow_id == run.id,
                            AgentExecution.status == "running",
                        )
                    ):
                        execution.status = "failed"
                        execution.error = "Interrupted by server shutdown."
                        execution.completed_at = utcnow()

    def submit(self, workflow_id: str) -> None:
        if not get_settings().workers_enabled:
            return
        with self.mutex:
            if self.executor is None:
                self.executor = ThreadPoolExecutor(
                    max_workers=get_settings().max_concurrent_workflows,
                    thread_name_prefix="solutionforge-workflow",
                )
            future = self.futures.get(workflow_id)
            if future and not future.done():
                # A workflow may be approved just before its previous worker finishes.
                # Chain the next execution so the approval is not lost.
                future.add_done_callback(lambda _: self._resubmit_if_queued(workflow_id))
                return
            self.futures[workflow_id] = self.executor.submit(self.execute, workflow_id)

    def _resubmit_if_queued(self, workflow_id: str) -> None:
        with self.mutex:
            self.futures.pop(workflow_id, None)
        with session_scope() as db:
            run = db.get(WorkflowRun, workflow_id)
            queued = bool(run and run.status == "queued")
        if queued:
            self.submit(workflow_id)

    def execute(self, workflow_id: str) -> None:
        engine = None
        try:
            with session_scope() as db:
                lock(db)
                run = db.get(WorkflowRun, workflow_id)
                if not run or run.status != "queued":
                    return
                run.status = "running"
                run.started_at = run.started_at or utcnow()
                run.error = None
                run.error_code = None
                project = db.get(Project, run.project_id)
                project.status = "running"
            engine = WorkflowEngine(workflow_id)
            paused = engine.run()
            state = load_state(workflow_id)
            with session_scope() as db:
                lock(db)
                run = db.get(WorkflowRun, workflow_id)
                project = db.get(Project, run.project_id)
                run.elapsed_seconds = engine.elapsed()
                if run.cancel_requested:
                    run.status = "cancelled"
                    run.completed_at = utcnow()
                    project.status = "cancelled"
                elif paused:
                    run.status = "awaiting_approval"
                    project.status = "awaiting_approval"
                    proposal = db.scalar(select(Proposal).where(Proposal.project_id == project.id))
                    if run.stage == "final_review" and proposal:
                        proposal.status = "pending_review"
                    notify(db, run.user_id, "Review required", f"{project.name} is waiting for your review.", project.id)
                else:
                    if run.mode == "full":
                        approved = db.scalar(
                            select(ApprovalRequest.id).where(
                                ApprovalRequest.workflow_id == run.id,
                                ApprovalRequest.kind == "final_proposal",
                                ApprovalRequest.status == "approved",
                            )
                        )
                        if not approved or not state.validation_results or not state.validation_results.get("passed"):
                            raise AppError(409, "validation_failed", "The workflow ended without successful validation and approval.")
                        project.status = "completed"
                        proposal = db.scalar(select(Proposal).where(Proposal.project_id == project.id))
                        if proposal:
                            proposal.status = "approved"
                    else:
                        project.status = "analyzed"
                    run.status = "completed"
                    run.progress = 100
                    run.completed_at = utcnow()
                    notify(db, run.user_id, "Workflow completed", f"{project.name}: workflow completed.", project.id, "success")
                    if run.mode == "full" and state.proposal_draft:
                        from app.retrieval.service import index_text

                        content = "\n\n".join(
                            f"{section['title']}\n{section['content']}"
                            for section in state.proposal_draft["sections"]
                        )
                        index_text(
                            db, project,
                            source_type="deliverable",
                            source_id=run.id,
                            title=state.proposal_draft["title"],
                            content=content,
                            metadata={"label": "Approved proposal"},
                        )
                log_activity(db, None, f"workflow.{run.status}", f"Workflow {run.status.replace('_', ' ')}.", project)
        except Exception as exc:
            code = exc.code if isinstance(exc, AppError) else "workflow_error"
            message = redact(exc.message if isinstance(exc, AppError) else f"Workflow failed ({type(exc).__name__}).")
            if not isinstance(exc, AppError):
                logger.exception("Workflow execution failed")
                record_error("workflow", message, {"workflow_id": workflow_id})
            with session_scope() as db:
                lock(db)
                run = db.get(WorkflowRun, workflow_id)
                if run:
                    run.status = "cancelled" if code == "workflow_cancelled" else "failed"
                    run.error = message
                    run.error_code = code
                    run.completed_at = utcnow()
                    if engine:
                        run.elapsed_seconds = engine.elapsed()
                    project = db.get(Project, run.project_id)
                    if project:
                        project.status = run.status
                    for approval in db.scalars(
                        select(ApprovalRequest).where(
                            ApprovalRequest.workflow_id == workflow_id,
                            ApprovalRequest.status == "pending_review",
                        )
                    ):
                        approval.status = "superseded"
                    notify(db, run.user_id, "Workflow stopped", message, run.project_id, "error")

    def stop(self) -> None:
        with self.mutex:
            executor = self.executor
            self.executor = None
        if executor:
            executor.shutdown(wait=False, cancel_futures=True)


manager = WorkflowManager()
