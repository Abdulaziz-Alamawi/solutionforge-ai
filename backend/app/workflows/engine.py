import hashlib
import json
import re
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send, interrupt
from sqlalchemy import select

from app.agents.domains import get_domain
from app.agents.registry import REGISTRY, get_agent
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.logging import redact
from app.database.base import new_id, utcnow
from app.database.session import lock, session_scope
from app.evaluation.rules import (
    deduplicate_overlapping_requirements,
    filter_source_ids,
    ground_products,
    ground_requirements,
    score_qa,
    validate_deliverables,
)
from app.models import (
    AgentDefinition,
    AgentExecution,
    ApprovalRequest,
    DocumentChunk,
    Project,
    User,
    WorkflowRun,
)
from app.providers import get_ai
from app.research.providers import research
from app.retrieval.service import chunk_result, embed_project, index_text, retrieve, scope_query
from app.services.costs import calculate_bom, verify_ai_prices
from app.usage_management.budget import UsageContext, check_execution_allowed
from app.usage_management.platform import get_platform
from app.workflows.checkpoints import DatabaseSaver
from app.workflows.persistence import load_state, persist_result, save_research_sources, update_state
from app.workflows.state import WorkflowState

_AGENT_ALIASES = {
    "cost estimator": "cost_estimation",
    "cost_estimator": "cost_estimation",
    "cost estimation": "cost_estimation",
    "bom agent": "cost_estimation",
    "solution architect": "solution_architect",
    "project planning": "project_planning",
    "proposal writer": "proposal_writer",
}


def revision_target(value: str) -> str:
    raw = (value or "").strip()
    if raw in REGISTRY:
        return raw
    key = raw.lower().replace("-", " ").replace("_", " ")
    if key in _AGENT_ALIASES:
        return _AGENT_ALIASES[key]
    underscored = key.replace(" ", "_")
    return underscored if underscored in REGISTRY else raw


class GraphData(TypedDict, total=False):
    workflow_id: str
    agent: str


STAGE_PROGRESS = {
    "initialization": 3,
    "planning": 8,
    "analysis": 15,
    "requirements_review": 25,
    "specialists": 35,
    "architecture": 52,
    "architecture_review": 58,
    "cost_planning": 63,
    "commercial_review": 70,
    "proposal": 75,
    "quality": 84,
    "validation": 94,
    "final_review": 100,
}


def context(workflow_id: str, state: WorkflowState, agent: str = "") -> UsageContext:
    return UsageContext(state.user_id, state.organization_id, state.project_id, workflow_id, agent)


class WorkflowEngine:
    def __init__(self, workflow_id: str):
        self.workflow_id = workflow_id
        self.started = time.monotonic()
        with session_scope() as db:
            run = db.get(WorkflowRun, workflow_id)
            self.previous_elapsed = run.elapsed_seconds

    def elapsed(self) -> int:
        return self.previous_elapsed + int(time.monotonic() - self.started)

    def guard(self) -> None:
        with session_scope() as db:
            run = db.get(WorkflowRun, self.workflow_id)
            if run.cancel_requested:
                raise AppError(409, "workflow_cancelled", "The workflow was cancelled.")
            user = db.get(User, run.user_id)
            project = db.get(Project, run.project_id)
            if not user or not project or project.owner_id != user.id or project.organization_id != user.organization_id:
                raise AppError(403, "forbidden", "Workflow access is no longer valid.")
            check_execution_allowed(db, user)
            cfg = get_platform(db)
            if self.elapsed() >= cfg.max_workflow_seconds:
                raise AppError(408, "workflow_timeout", "The workflow exceeded its maximum duration.")

    def stage(self, name: str) -> None:
        with session_scope() as db:
            run = db.get(WorkflowRun, self.workflow_id)
            run.stage = name
            run.progress = STAGE_PROGRESS.get(name, run.progress)
            run.elapsed_seconds = self.elapsed()

    def done(self, task: str) -> bool:
        return task in load_state(self.workflow_id).completed_tasks

    def mark(self, task: str) -> None:
        def change(state: WorkflowState):
            if task not in state.completed_tasks:
                state.completed_tasks.append(task)
        update_state(self.workflow_id, change)

    def initialize(self, _: GraphData) -> dict:
        self.guard()
        self.stage("initialization")
        if self.done("initialization"):
            return {}
        state = load_state(self.workflow_id)
        ctx = context(self.workflow_id, state, "retrieval")
        with session_scope() as db:
            project = db.get(Project, state.project_id)
            user_text = []
            if project.description:
                user_text.append(project.description)
            if project.requirements_text:
                user_text.append(project.requirements_text)
            if project.objectives:
                user_text.append("Project objectives:\n" + "\n".join(project.objectives))
            if project.constraints:
                user_text.append("Project constraints:\n" + "\n".join(project.constraints))
            index_text(
                db, project,
                source_type="project_knowledge",
                source_id=project.id,
                title="Project information entered by user",
                content="\n\n".join(user_text),
                metadata={"label": "Project details"},
            )
        embed_project(ctx)
        with session_scope() as db:
            project = db.get(Project, state.project_id)
            chunks = db.scalars(
                scope_query(project).order_by(DocumentChunk.created_at, DocumentChunk.chunk_index)
            ).all()
            sources = [chunk_result(c, 1.0) for c in chunks]
        if not sources:
            raise AppError(422, "no_project_content", "Add project requirements or upload a readable document.")
        update_state(self.workflow_id, lambda s: setattr(s, "research_sources", sources))
        save_research_sources(self.workflow_id, sources)
        self.mark("initialization")
        return {}

    def sources_for(self, state: WorkflowState, agent: str) -> list[dict]:
        # Preserve all initial sources when the project is small.
        if len(state.research_sources) <= 16:
            return state.research_sources
        spec = REGISTRY[agent]
        query = f"{spec.name} {spec.responsibility} {state.description}"
        ctx = context(self.workflow_id, state, agent)
        vector = None
        model = None
        # Use stored vectors only through the retrieval service; query embedding is cached per run.
        cache_key = agent
        if not hasattr(self, "_query_vectors"):
            self._query_vectors = {}
        if cache_key in self._query_vectors:
            vector, model = self._query_vectors[cache_key]
        else:
            vectors, model = get_ai().embeddings(ctx, [query[:4000]])
            vector = vectors[0]
            self._query_vectors[cache_key] = (vector, model)
        with session_scope() as db:
            project = db.get(Project, state.project_id)
            found = retrieve(db, project, query, limit=12, query_vector=vector, embedding_model=model)
        by_id = {s["id"]: s for s in state.research_sources}
        selected = [by_id[s["id"]] for s in found if s["id"] in by_id]
        for source in state.research_sources:
            if source["id"].startswith("web:") and source["id"] not in {s["id"] for s in selected}:
                selected.append(source)
        # Include sources cited by extracted requirements so later agents can verify evidence.
        cited = {
            sid
            for req in state.extracted_requirements
            for sid in req.get("source_ids", [])
        }
        for sid in cited:
            if len(selected) >= 24:
                break
            if sid in by_id and sid not in {s["id"] for s in selected}:
                selected.append(by_id[sid])
        return selected

    def execute(self, agent: str, sources: list[dict] | None = None, persist: bool = True) -> dict:
        state = load_state(self.workflow_id)
        if persist and agent in state.completed_tasks:
            return state.agent_results[agent]
        spec = REGISTRY[agent]
        self.guard()
        with session_scope() as db:
            definition = db.scalar(select(AgentDefinition).where(AgentDefinition.key == agent))
            if definition and not definition.enabled:
                raise AppError(409, "agent_disabled", f"{spec.name} is disabled by the administrator.")

        selected_sources = self.sources_for(state, agent) if sources is None else sources
        # Provider performs bounded retries for API and structured-output errors.
        # Retry semantic validation failures once.
        for attempt in range(1, 3):
            self.guard()
            with session_scope() as db:
                lock(db)
                run = db.get(WorkflowRun, self.workflow_id)
                cfg = get_platform(db)
                if run.execution_count >= cfg.max_agent_executions:
                    raise AppError(403, "execution_limit", "The workflow reached its maximum number of agent executions.")
                run.execution_count += 1
                state = WorkflowState.model_validate(run.state)
                data = get_agent(agent).build_input(state, selected_sources)
                assignment = next((a for a in state.selected_agents if a["agent"] == agent), None)
                execution = AgentExecution(
                    project_id=state.project_id,
                    workflow_id=self.workflow_id,
                    agent=agent,
                    task=assignment["task"] if assignment else spec.responsibility,
                    status="running",
                    attempt=attempt,
                    revision=state.revision,
                    input_data=data.model_dump(mode="json"),
                    started_at=utcnow(),
                )
                db.add(execution)
                db.flush()
                execution_id = execution.id
            started = time.perf_counter()
            try:
                output = get_agent(agent).run(data, context(self.workflow_id, state, agent))
                result = output.model_dump(mode="json")
                if agent == "rfp_analyst":
                    result = ground_requirements(result, selected_sources)
                    result["requirements"] = deduplicate_overlapping_requirements(result["requirements"], selected_sources)
                elif agent == "product_research":
                    result = ground_products(result, selected_sources)
                elif agent == "quality_assurance":
                    with session_scope() as db:
                        threshold = get_platform(db).qa_min_score
                    result = score_qa(result, threshold)
                else:
                    result = filter_source_ids(result, selected_sources)
            except Exception as exc:
                message = exc.message if isinstance(exc, AppError) else str(exc)
                with session_scope() as db:
                    execution = db.get(AgentExecution, execution_id)
                    execution.status = "failed"
                    execution.error = redact(message)[:4000]
                    execution.completed_at = utcnow()
                    execution.duration_ms = int((time.perf_counter() - started) * 1000)
                if isinstance(exc, ValueError) and attempt == 1:
                    update_state(
                        self.workflow_id,
                        lambda s, detail=message: s.feedback.__setitem__(agent, [f"Correct the previous output: {detail}"]),
                    )
                    continue
                raise

            if persist:
                def save(s: WorkflowState, result=result, selected_sources=selected_sources):
                    s.agent_results[agent] = result
                    if agent == "rfp_analyst":
                        s.extracted_requirements = result["requirements"]
                    elif agent == "business_analyst":
                        s.assumptions = list(dict.fromkeys(s.assumptions + result["assumptions"]))
                    elif agent == "product_research":
                        s.product_recommendations = result["products"]
                    elif agent == "solution_architect":
                        s.architecture = result
                    elif agent == "cost_estimation":
                        items = verify_ai_prices(result["items"], selected_sources)
                        calculated = calculate_bom(items, s.currency)
                        from app.services.costs import apply_commercial

                        previous = s.cost_estimates or {}
                        apply_commercial(
                            calculated["summary"],
                            previous.get("discount_percent", 0),
                            previous.get("vat_percent", 0),
                        )
                        s.bom = calculated["items"]
                        s.cost_estimates = calculated["summary"]
                    elif agent == "project_planning":
                        s.implementation_plan = result
                    elif agent == "proposal_writer":
                        s.proposal_draft = result
                    elif agent == "quality_assurance":
                        s.qa_findings = result["evaluations"]
                update_state(self.workflow_id, save)
                persist_result(self.workflow_id, agent, result)
                self.mark(agent)

            with session_scope() as db:
                execution = db.get(AgentExecution, execution_id)
                execution.status = "completed"
                execution.output_data = result
                execution.completed_at = utcnow()
                execution.duration_ms = int((time.perf_counter() - started) * 1000)
            return result
        raise RuntimeError("Agent execution ended unexpectedly.")

    def planning(self, _: GraphData) -> dict:
        self.stage("planning")
        if self.done("planning"):
            return {}
        result = self.execute("orchestrator")
        state = load_state(self.workflow_id)
        with session_scope() as db:
            disabled = {
                d.key for d in db.scalars(select(AgentDefinition).where(AgentDefinition.enabled.is_(False)))
            }
        allowed = {
            key for key, spec in REGISTRY.items()
            if spec.stage in ("specialists", "research") and key not in disabled
        }
        selected: dict[str, dict] = {}
        for item in result["selected_agents"]:
            if item["agent"] in allowed:
                selected[item["agent"]] = {
                    "agent": item["agent"],
                    "reason": item["reason"],
                    "task": item["task"],
                }
        if "product_research" in allowed and "product_research" not in selected:
            selected["product_research"] = {
                "agent": "product_research",
                "reason": "Every case needs vendor options for the proposed solution.",
                "task": REGISTRY["product_research"].responsibility,
            }
        # Domain defaults ensure the primary discipline is always represented.
        for domain_key in [state.selected_domain, *state.additional_domains]:
            domain = get_domain(domain_key)
            if domain:
                for key in domain.agents:
                    if key in allowed and key not in selected:
                        selected[key] = {
                            "agent": key,
                            "reason": f"Required by the selected domain: {domain.name}.",
                            "task": REGISTRY[key].responsibility,
                        }
        text = " ".join(
            [state.description, state.requirements_text]
            + [s["content"] for s in state.research_sources[:30]]
        ).lower()
        for key in allowed:
            spec = REGISTRY[key]
            matches = [word for word in spec.keywords if re.search(r"(?<!\w)" + re.escape(word) + r"(?!\w)", text)]
            if matches and key not in selected:
                selected[key] = {
                    "agent": key,
                    "reason": "Project content refers to " + ", ".join(matches[:3]) + ".",
                    "task": spec.responsibility,
                }
        update_state(self.workflow_id, lambda s: setattr(s, "selected_agents", list(selected.values())))
        self.mark("planning")
        return {}

    def analyze_rfp(self, _: GraphData) -> dict:
        self.stage("analysis")
        if self.done("rfp_analyst"):
            return {}
        state = load_state(self.workflow_id)
        sources = [s for s in state.research_sources if s["source_type"] in ("project_document", "project_knowledge")]
        if len(sources) <= 16:
            self.execute("rfp_analyst", sources=sources)
            return {}

        # Analyze every project document chunk in bounded batches.
        combined: dict = {
            "summary": "", "requirements": [], "missing_information": [],
            "contradictions": [], "risks": [], "clarification_questions": [], "critical_decisions": [],
        }
        summaries = []
        for start in range(0, len(sources), 12):
            batch_key = f"rfp_batch:{state.revision}:{start}"
            current = load_state(self.workflow_id)
            if batch_key in current.agent_results:
                part = current.agent_results[batch_key]
            else:
                part = self.execute("rfp_analyst", sources=sources[start:start + 12], persist=False)
                update_state(self.workflow_id, lambda s, p=part, k=batch_key: s.agent_results.__setitem__(k, p))
            summaries.append(part["summary"])
            combined["requirements"].extend(part["requirements"])
            for key in ("missing_information", "contradictions", "risks", "clarification_questions", "critical_decisions"):
                combined[key] = list(dict.fromkeys(combined[key] + part[key]))
        combined["summary"] = "\n\n".join(summaries)
        combined["requirements"] = deduplicate_overlapping_requirements(combined["requirements"], sources)
        for index, requirement in enumerate(combined["requirements"], 1):
            requirement["code"] = f"R-{index:03d}"

        def save(s: WorkflowState):
            s.agent_results["rfp_analyst"] = combined
            s.extracted_requirements = combined["requirements"]
            s.agent_results = {k: v for k, v in s.agent_results.items() if not k.startswith("rfp_batch:")}
        update_state(self.workflow_id, save)
        persist_result(self.workflow_id, "rfp_analyst", combined)
        self.mark("rfp_analyst")
        return {}

    def business(self, _: GraphData) -> dict:
        self.stage("analysis")
        if self.done("business_analyst"):
            return {}
        self.execute("business_analyst")
        return {}

    def gate(self, kind: str, title: str, description: str, details: dict) -> None:
        self.guard()
        fingerprint = hashlib.sha256(json.dumps(details, sort_keys=True, default=str).encode()).hexdigest()
        with session_scope() as db:
            run = db.get(WorkflowRun, self.workflow_id)
            existing = db.scalars(
                select(ApprovalRequest)
                .where(ApprovalRequest.workflow_id == self.workflow_id, ApprovalRequest.kind == kind)
                .order_by(ApprovalRequest.created_at.desc())
            ).all()
            approval = next((a for a in existing if (a.data or {}).get("fingerprint") == fingerprint), None)
            if approval is None:
                for old in existing:
                    if old.status == "pending_review":
                        old.status = "superseded"
                approval = ApprovalRequest(
                    project_id=run.project_id,
                    workflow_id=run.id,
                    kind=kind,
                    title=title,
                    description=description,
                    status="pending_review",
                    data={"fingerprint": fingerprint, **details},
                )
                db.add(approval)
                db.flush()
            approval_id = approval.id
            status = approval.status
        if status == "approved":
            return
        if status in ("rejected", "requires_changes"):
            raise AppError(
                409,
                "approval_" + status,
                "The reviewer rejected this stage." if status == "rejected" else "The reviewer requested changes.",
            )
        interrupt({"approval_id": approval_id, "kind": kind})
        # Re-read the decision after resumption; never trust an arbitrary resume payload.
        with session_scope() as db:
            approval = db.get(ApprovalRequest, approval_id)
            if approval.status != "approved":
                if kind == "final_proposal":
                    replacement = db.scalar(
                        select(ApprovalRequest)
                        .where(
                            ApprovalRequest.workflow_id == self.workflow_id,
                            ApprovalRequest.kind == "final_proposal",
                        )
                        .order_by(ApprovalRequest.created_at.desc())
                        .limit(1)
                    )
                    if replacement and replacement.status == "approved":
                        return
                raise AppError(409, "approval_required", "This stage requires approval.")

    def requirements_review(self, _: GraphData) -> dict:
        self.stage("requirements_review")
        state = load_state(self.workflow_id)
        rfp = state.agent_results["rfp_analyst"]
        issues = list(rfp.get("critical_decisions", [])) + list(rfp.get("contradictions", []))
        ungrounded = [r for r in rfp["requirements"] if not r.get("_grounded")]
        if ungrounded:
            issues.append(
                "Some extracted requirements could not be matched to original source text: "
                + ", ".join(r["code"] for r in ungrounded)
            )
        if issues:
            self.gate(
                "requirements",
                "Review requirements and open questions",
                "Review the ambiguities, contradictions, and unverified requirements before continuing.",
                {"issues": issues},
            )
        return {}

    def after_requirements(self, data: GraphData):
        state = load_state(self.workflow_id)
        if state.mode == "analysis":
            return END
        return self.dispatch_specialists(data)

    def dispatch_specialists(self, _: GraphData):
        self.stage("specialists")
        state = load_state(self.workflow_id)
        sends = [
            Send("specialist", {"workflow_id": self.workflow_id, "agent": item["agent"]})
            for item in state.selected_agents
            if item["agent"] != "product_research"
        ]
        return sends or "solution_architect"

    def specialist(self, data: GraphData) -> dict:
        agent = data["agent"]
        if agent == "product_research":
            self.prepare_research()
        self.execute(agent)
        return {}

    def prepare_research(self) -> None:
        if self.done("research_collection"):
            return
        state = load_state(self.workflow_id)
        domain = get_domain(state.selected_domain)
        # Send only a general domain query, not confidential document contents.
        query = f"{domain.name if domain else state.selected_domain} official technical documentation"
        sources, limitations = research(state.user_id, state.organization_id, query)
        web = []
        for source in sources:
            web.append(
                {
                    **source,
                    "id": f"web:{new_id()}",
                    "location": source["url"],
                }
            )

        def save(s: WorkflowState):
            s.research_sources = [x for x in s.research_sources if not x["id"].startswith("web:")] + web
            s.research_limitations = limitations
        updated = update_state(self.workflow_id, save)
        if web:
            with session_scope() as db:
                project = db.get(Project, state.project_id)
                for source in web:
                    index_text(
                        db, project,
                        source_type="research",
                        source_id=source["id"],
                        title=source["title"],
                        content=source["content"],
                        metadata={"url": source["url"], "label": source["url"]},
                    )
        save_research_sources(self.workflow_id, updated.research_sources)
        self.mark("research_collection")

    def architecture(self, _: GraphData) -> dict:
        self.stage("architecture")
        self.execute("solution_architect")
        return {}

    def architecture_review(self, _: GraphData) -> dict:
        state = load_state(self.workflow_id)
        tradeoffs = state.agent_results["solution_architect"].get("tradeoffs_requiring_approval", [])
        self.stage("architecture_review")
        self.gate(
            "architecture",
            "Approve the solution architecture",
            "Review and edit the proposed solution before product research.",
            {"issues": tradeoffs or ["Review the architecture, components, and implementation approach."]},
        )
        return {}

    def product_research(self, _: GraphData) -> dict:
        self.stage("research")
        state = load_state(self.workflow_id)
        if any(item["agent"] == "product_research" for item in state.selected_agents):
            self.prepare_research()
            if not self.done("product_research"):
                self.execute("product_research")
        return {}

    def product_review(self, _: GraphData) -> dict:
        state = load_state(self.workflow_id)
        products = state.agent_results.get("product_research", {}).get("products", [])
        self.stage("research")
        self.gate(
            "products",
            "Approve product research",
            "Select the vendor products to carry into the bill of materials.",
            {"issues": [f"{len(products)} product option(s) are ready for review."] if products else ["No vendor products were found. Review the limitation before continuing."]},
        )
        return {}

    def dispatch_costs(self, _: GraphData):
        self.stage("cost_planning")
        return [
            Send("specialist_cost", {"workflow_id": self.workflow_id, "agent": "cost_estimation"}),
            Send("specialist_cost", {"workflow_id": self.workflow_id, "agent": "project_planning"}),
        ]

    def commercial_review(self, _: GraphData) -> dict:
        state = load_state(self.workflow_id)
        cost = state.agent_results["cost_estimation"]
        self.stage("commercial_review")
        self.gate(
            "commercial",
            "Confirm pricing and commercial assumptions",
            "Review the bill of materials, missing prices, and commercial assumptions before generating the proposal.",
            {
                "issues": cost.get("commercial_assumptions", []) + cost.get("missing_information", []),
                "bom": state.bom,
                "summary": state.cost_estimates,
            },
        )
        return {}

    def proposal(self, _: GraphData) -> dict:
        self.stage("proposal")
        self.execute("proposal_writer")
        return {}

    def quality(self, _: GraphData) -> dict:
        self.stage("quality")
        self.execute("quality_assurance")
        return {}

    def after_quality(self, _: GraphData) -> str:
        state = load_state(self.workflow_id)
        failed = [e for e in state.qa_findings if not e.get("passed", False)]
        if not failed:
            return "validation"
        with session_scope() as db:
            maximum = get_platform(db).max_revisions
        if state.revision >= maximum:
            return "validation"
        return "revision"

    def revision(self, _: GraphData) -> dict:
        self.guard()

        def change(s: WorkflowState):
            failed = [e for e in s.qa_findings if not e.get("passed", False)]
            targets = set()
            feedback: dict[str, list[str]] = {}
            for finding in failed:
                target = revision_target(finding.get("responsible_agent", ""))
                if target not in REGISTRY or target in ("orchestrator", "quality_assurance", "final_validation"):
                    target = "proposal_writer"
                targets.add(target)
                feedback.setdefault(target, []).extend(
                    finding.get("findings", []) + [finding.get("recommended_correction", "")]
                )
            invalidated = set(targets)
            # Downstream deliverables must reflect any upstream correction.
            order = [
                ({"rfp_analyst"}, {"business_analyst"}),
            ]
            if "rfp_analyst" in invalidated:
                invalidated.update(order[0][1])
            specialist_keys = {a["agent"] for a in s.selected_agents}
            if invalidated & {"rfp_analyst", "business_analyst"}:
                invalidated.update(specialist_keys)
            if invalidated & ({"rfp_analyst", "business_analyst"} | specialist_keys):
                invalidated.add("solution_architect")
            if "solution_architect" in invalidated:
                invalidated.update({"cost_estimation", "project_planning"})
            if invalidated - {"proposal_writer"}:
                invalidated.add("proposal_writer")
            invalidated.add("quality_assurance")
            s.revision += 1
            s.revision_history.append(
                {
                    "revision": s.revision,
                    "agents": sorted(invalidated),
                    "findings": failed,
                    "created_at": utcnow().isoformat(),
                }
            )
            s.completed_tasks = [t for t in s.completed_tasks if t not in invalidated]
            s.feedback = {k: [v for v in values if v] for k, values in feedback.items()}
        update_state(self.workflow_id, change)
        return {}

    def after_revision(self, data: GraphData):
        state = load_state(self.workflow_id)
        if "rfp_analyst" not in state.completed_tasks:
            return "rfp_analyst"
        if "business_analyst" not in state.completed_tasks:
            return "business_analyst"
        if any(a["agent"] not in state.completed_tasks for a in state.selected_agents):
            return self.dispatch_specialists(data)
        if "solution_architect" not in state.completed_tasks:
            return "solution_architect"
        if any(k not in state.completed_tasks for k in ("cost_estimation", "project_planning")):
            return self.dispatch_costs(data)
        return "proposal_writer"

    def validation(self, _: GraphData) -> dict:
        self.guard()
        self.stage("validation")
        state = load_state(self.workflow_id)
        with session_scope() as db:
            threshold = get_platform(db).qa_min_score
        result = validate_deliverables(state, threshold)
        update_state(self.workflow_id, lambda s: setattr(s, "validation_results", result))
        from app.models import QAEvaluation

        with session_scope() as db:
            db.add(
                QAEvaluation(
                    project_id=state.project_id,
                    workflow_id=self.workflow_id,
                    kind="validation",
                    revision=state.revision,
                    dimension="final_validation",
                    score=round(100 * sum(c["passed"] for c in result["checks"]) / len(result["checks"]), 2),
                    severity="none" if result["passed"] else "critical",
                    findings=result["issues"],
                    evidence=[c["message"] for c in result["checks"] if c["passed"]],
                    recommended_correction="" if result["passed"] else "Resolve the validation issues and run a new analysis.",
                    passed=result["passed"],
                )
            )
        if not result["passed"]:
            raise AppError(
                422,
                "validation_failed",
                "Final validation did not pass. Review the quality findings before starting another analysis.",
                details=result["issues"],
            )
        return {}

    def final_review(self, _: GraphData) -> dict:
        self.stage("final_review")
        state = load_state(self.workflow_id)
        self.gate(
            "final_proposal",
            "Approve final proposal",
            "Review the proposal and deliverables. Approval marks the project complete and does not send the proposal to anyone.",
            {"proposal": state.proposal_draft},
        )
        return {}

    def build(self):
        graph = StateGraph(GraphData)
        graph.add_node("initialization", self.initialize)
        graph.add_node("planning", self.planning)
        graph.add_node("rfp_analyst", self.analyze_rfp)
        graph.add_node("business_analyst", self.business)
        graph.add_node("requirements_review", self.requirements_review)
        graph.add_node("specialist", self.specialist)
        graph.add_node("solution_architect", self.architecture)
        graph.add_node("architecture_review", self.architecture_review)
        graph.add_node("product_research", self.product_research)
        graph.add_node("product_review", self.product_review)
        graph.add_node("specialist_cost", self.specialist)
        graph.add_node("commercial_review", self.commercial_review)
        graph.add_node("proposal_writer", self.proposal)
        graph.add_node("quality_assurance", self.quality)
        graph.add_node("revision", self.revision)
        graph.add_node("validation", self.validation)
        graph.add_node("final_review", self.final_review)

        graph.add_edge(START, "initialization")
        graph.add_edge("initialization", "planning")
        graph.add_edge("planning", "rfp_analyst")
        graph.add_edge("rfp_analyst", "business_analyst")
        graph.add_edge("business_analyst", "requirements_review")
        graph.add_conditional_edges("requirements_review", self.after_requirements, ["specialist", "solution_architect", END])
        graph.add_edge("specialist", "solution_architect")
        graph.add_edge("solution_architect", "architecture_review")
        graph.add_edge("architecture_review", "product_research")
        graph.add_edge("product_research", "product_review")
        graph.add_conditional_edges("product_review", self.dispatch_costs, ["specialist_cost"])
        graph.add_edge("specialist_cost", "commercial_review")
        graph.add_edge("commercial_review", "proposal_writer")
        graph.add_edge("proposal_writer", "quality_assurance")
        graph.add_conditional_edges("quality_assurance", self.after_quality, ["revision", "validation"])
        graph.add_conditional_edges(
            "revision",
            self.after_revision,
            [
                "rfp_analyst", "business_analyst", "specialist", "solution_architect",
                "specialist_cost", "proposal_writer",
            ],
        )
        graph.add_edge("validation", "final_review")
        graph.add_edge("final_review", END)
        return graph.compile(checkpointer=DatabaseSaver(self.workflow_id))

    def run(self) -> bool:
        """Run or resume the graph. Return True when paused for human approval."""
        from langgraph.types import Command

        graph = self.build()
        config = {
            "configurable": {"thread_id": self.workflow_id},
            "max_concurrency": get_settings().max_parallel_agents,
            "recursion_limit": 100,
        }
        snapshot = graph.get_state(config)
        if snapshot.values or snapshot.next:
            if snapshot.next:
                interrupted = any(task.interrupts for task in snapshot.tasks)
                if interrupted:
                    graph.invoke(Command(resume=True), config=config)
                else:
                    graph.invoke(None, config=config)
        else:
            graph.invoke({"workflow_id": self.workflow_id}, config=config)
        snapshot = graph.get_state(config)
        return bool(snapshot.next)
