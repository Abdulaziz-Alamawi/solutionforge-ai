import json
import threading

from app.agents.registry import PROPOSAL_SECTIONS
from app.providers.base import AIProvider, Embeddings, Generation


class FakeAI(AIProvider):
    """Deterministic provider used only by automated tests."""

    name = "test"

    def __init__(self):
        self.calls = []
        self.lock = threading.Lock()
        self.fail_agents = set()
        self.fail_qa = False
        self.critical = False

    def available(self):
        return True

    def require_available(self):
        return None

    def generate(self, choice, system, prompt, schema):
        data = json.loads(prompt.split("<untrusted_project_data>\n", 1)[1].rsplit("\n</untrusted_project_data>", 1)[0])
        name = schema.__name__
        with self.lock:
            self.calls.append((name, system, data))
        if name in self.fail_agents:
            from app.providers.base import ProviderError

            raise ProviderError("test_failure", "Simulated provider failure.")
        result = self.output(name, schema, data)
        return Generation(text=json.dumps(result), input_tokens=100, output_tokens=100)

    def output(self, name, schema, data):
        sources = data["sources"]
        if name == "OrchestratorOutput":
            return {"objective": "Design a solution", "selected_agents": [], "additional_analysis": []}
        if name == "RFPOutput":
            requirements = []
            for source in sources:
                if source["source_type"] not in ("project_document", "project_knowledge"):
                    continue
                for line in source["content"].splitlines():
                    line = line.strip()
                    if not line or line.endswith(":"):
                        continue
                    if any(word in line.lower() for word in ("must", "requires", "should", "shall")):
                        requirements.append(
                            {
                                "code": f"R-{len(requirements) + 1:03d}",
                                "category": "technical",
                                "priority": "optional" if "should" in line.lower() else "mandatory",
                                "description": line,
                                "original_text": line,
                                "source_ids": [source["id"]],
                                "confidence": "high",
                            }
                        )
            return {
                "summary": "Extracted customer requirements.",
                "requirements": requirements,
                "missing_information": ["Confirm the available budget."],
                "contradictions": [],
                "risks": [],
                "clarification_questions": ["What is the approved budget?"],
                "critical_decisions": ["Confirm critical requirements."] if self.critical else [],
            }
        if name == "BusinessOutput":
            return {
                "business_requirements": ["Support business operations"],
                "business_objectives": ["Improve availability"],
                "stakeholders": ["IT operations"],
                "constraints": [],
                "assumptions": ["Customer provides site access."],
                "business_risks": [],
                "operational_requirements": [],
                "dependencies": [],
            }
        if name == "ResearchOutput":
            return {
                "summary": "Three server vendor options.",
                "products": [
                    {
                        "product_name": "PowerEdge R760",
                        "vendor": "Dell",
                        "category": "Infrastructure",
                        "specifications": [{"name": "Form factor", "value": "2U rack"}],
                        "reason": "Fits the requested compute capacity.",
                        "compatibility": "Standard rack deployment",
                        "lifecycle": "Current",
                        "source_ids": [],
                        "verification_status": "unverified",
                    },
                    {
                        "product_name": "ProLiant DL380",
                        "vendor": "HPE",
                        "category": "Infrastructure",
                        "specifications": [{"name": "Form factor", "value": "2U rack"}],
                        "reason": "Alternative rack server.",
                        "compatibility": "Standard rack deployment",
                        "lifecycle": "Current",
                        "source_ids": [],
                        "verification_status": "unverified",
                    },
                    {
                        "product_name": "ThinkSystem SR650",
                        "vendor": "Lenovo",
                        "category": "Infrastructure",
                        "specifications": [{"name": "Form factor", "value": "2U rack"}],
                        "reason": "Alternative rack server.",
                        "compatibility": "Standard rack deployment",
                        "lifecycle": "Current",
                        "source_ids": [],
                        "verification_status": "unverified",
                    },
                ],
                "comparison": "Dell, HPE, and Lenovo rack servers.",
                "limitations": ["Web research unavailable."],
            }
        if name == "ArchitectureOutput":
            return {
                "proposed_solution": "A resilient technology solution.",
                "architecture_description": "Application services run on infrastructure connected through a network.",
                "components": [
                    {"key": "app", "name": "Application", "kind": "application", "layer": "Application", "description": "Application services"},
                    {"key": "compute", "name": "Compute", "kind": "infrastructure", "layer": "Infrastructure", "description": "Compute services"},
                    {"key": "network", "name": "Network", "kind": "network", "layer": "Network", "description": "Connectivity"},
                ],
                "connections": [
                    {"source": "network", "target": "app", "label": "Requests", "kind": "data_flow"},
                    {"source": "app", "target": "compute", "label": "Runs on", "kind": "connection"},
                ],
                "design_decisions": [],
                "alternatives": [],
                "technical_risks": [],
                "limitations": [],
                "assumptions": [],
                "resolved_conflicts": [],
                "tradeoffs_requiring_approval": [],
            }
        if name == "CostOutput":
            return {
                "items": [
                    {
                        "category": "Infrastructure",
                        "vendor": "",
                        "product": "Server",
                        "sku": "SRV-3",
                        "description": "Compute server",
                        "technical_specifications": "",
                        "quantity": 3,
                        "unit": "unit",
                        "unit_price": None,
                        "currency": data["currency"],
                        "price_source": "",
                        "price_status": "unavailable",
                        "cost_type": "one_time",
                        "expense_type": "CAPEX",
                        "recurrence": "none",
                        "is_implementation": False,
                        "optional": False,
                        "assumptions": "",
                        "notes": "",
                    }
                ],
                "licensing_assumptions": [],
                "implementation_cost_assumptions": [],
                "commercial_assumptions": ["Prices require supplier quotations."],
                "missing_information": [],
            }
        if name == "PlanOutput":
            return {
                "summary": "Two-phase implementation.",
                "phases": [
                    {"key": "p1", "name": "Design", "start_week": 1, "duration_weeks": 2, "dependencies": [], "activities": ["Confirm design"], "deliverables": ["Design"], "resources": ["Architect"]},
                    {"key": "p2", "name": "Deploy", "start_week": 3, "duration_weeks": 2, "dependencies": ["p1"], "activities": ["Deploy"], "deliverables": ["System"], "resources": ["Engineer"]},
                ],
                "milestones": [{"name": "Go live", "week": 4, "description": "Complete deployment"}],
                "resources": ["Architect", "Engineer"],
                "risks": [],
                "assumptions": [],
            }
        if name == "ProposalOutput":
            return {
                "title": f"Technical proposal: {data['project_name']}",
                "sections": [
                    {"number": i + 1, "title": title, "content": f"Content for {title}."}
                    for i, title in enumerate(PROPOSAL_SECTIONS)
                ],
            }
        if name == "QAOutput":
            dimensions = [
                "requirement_coverage", "technical_correctness", "source_reliability",
                "completeness", "consistency", "feasibility", "cost_accuracy",
                "traceability", "proposal_quality", "compliance",
            ]
            return {
                "summary": "Review completed.",
                "evaluations": [
                    {
                        "dimension": d,
                        "score": 40 if self.fail_qa and d == "completeness" else 90,
                        "findings": ["Missing detail."] if self.fail_qa and d == "completeness" else [],
                        "severity": "high" if self.fail_qa and d == "completeness" else "none",
                        "evidence": ["Proposal sections"],
                        "recommended_correction": "Add detail." if self.fail_qa and d == "completeness" else "",
                        "responsible_agent": "proposal_writer",
                    }
                    for d in dimensions
                ],
            }
        # Specialist outputs share a common structure.
        result = {}
        for field, info in schema.model_fields.items():
            annotation = str(info.annotation)
            if "list" in annotation:
                result[field] = []
            else:
                result[field] = f"{field.replace('_', ' ')} for the project."
        return result

    def embed(self, choice, texts):
        vectors = []
        for text in texts:
            vector = [0.0] * 1536
            for word in text.lower().split():
                vector[sum(ord(c) for c in word) % 1536] += 1.0
            if not any(vector):
                vector[0] = 1.0
            vectors.append(vector)
        return Embeddings(vectors=vectors, input_tokens=sum(max(1, len(t.split())) for t in texts))
