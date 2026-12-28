from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Output(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SourceExcerpt(Output):
    id: str
    title: str
    location: str
    content: str
    source_type: str


class AgentInput(Output):
    project_name: str
    domain: str
    description: str
    objectives: list[str]
    constraints: list[str]
    currency: str
    context_json: str
    sources: list[SourceExcerpt]
    feedback: list[str]


class Selection(Output):
    agent: str
    reason: str
    task: str


class OrchestratorOutput(Output):
    objective: str
    selected_agents: list[Selection]
    additional_analysis: list[str]


class Requirement(Output):
    code: str
    category: Literal[
        "functional", "technical", "specification", "quantity", "deadline",
        "commercial", "compliance", "evaluation", "operational", "other",
    ]
    priority: Literal["mandatory", "optional", "unspecified"]
    description: str
    original_text: str
    source_ids: list[str]
    confidence: Literal["high", "medium", "low"]


class RFPOutput(Output):
    summary: str
    requirements: list[Requirement]
    missing_information: list[str]
    contradictions: list[str]
    risks: list[str]
    clarification_questions: list[str]
    critical_decisions: list[str]


class BusinessOutput(Output):
    business_requirements: list[str]
    business_objectives: list[str]
    stakeholders: list[str]
    constraints: list[str]
    assumptions: list[str]
    business_risks: list[str]
    operational_requirements: list[str]
    dependencies: list[str]


class SpecialistOutput(Output):
    summary: str
    recommendations: list[str]
    assumptions: list[str]
    risks: list[str]
    requirement_codes: list[str]
    source_ids: list[str]


class InfrastructureOutput(SpecialistOutput):
    infrastructure_design: str
    server_specifications: list[str]
    compute_requirements: list[str]
    compatibility_considerations: list[str]


class StorageOutput(SpecialistOutput):
    storage_architecture: str
    capacity_estimates: list[str]
    backup_recommendations: list[str]
    recovery_recommendations: list[str]
    data_protection_considerations: list[str]


class AIOutput(SpecialistOutput):
    ai_solution_design: str
    model_recommendations: list[str]
    infrastructure_requirements: list[str]
    integration_considerations: list[str]
    privacy_considerations: list[str]


class CloudOutput(SpecialistOutput):
    cloud_architecture: str
    deployment_recommendations: list[str]
    migration_considerations: list[str]
    cloud_cost_assumptions: list[str]


class SecurityOutput(SpecialistOutput):
    security_architecture: str
    security_requirements: list[str]
    risk_assessment: list[str]
    recommended_controls: list[str]


class NetworkingOutput(SpecialistOutput):
    network_architecture: str
    connectivity_requirements: list[str]
    network_components: list[str]
    redundancy_considerations: list[str]


class EnterpriseOutput(SpecialistOutput):
    application_requirements: list[str]
    proposed_application_architecture: str
    integration_plan: list[str]
    functional_scope: list[str]
    licensing_considerations: list[str]
    data_migration: list[str]


class SoftwareOutput(SpecialistOutput):
    application_architecture: str
    modules: list[str]
    integrations: list[str]
    data_flows: list[str]
    nonfunctional_requirements: list[str]


class NamedValue(Output):
    name: str
    value: str


class Product(Output):
    product_name: str
    vendor: str
    category: str
    specifications: list[NamedValue]
    reason: str
    compatibility: str
    lifecycle: str
    source_ids: list[str]
    verification_status: Literal["supported", "unverified"]


class ResearchOutput(Output):
    summary: str
    products: list[Product]
    comparison: str
    limitations: list[str]


class Component(Output):
    key: str
    name: str
    kind: Literal["infrastructure", "storage", "network", "cloud", "application", "security", "data", "external"]
    layer: str
    description: str


class Connection(Output):
    source: str
    target: str
    label: str
    kind: Literal["connection", "data_flow", "integration"]


class Decision(Output):
    decision: str
    rationale: str
    alternatives: list[str]


class ArchitectureOutput(Output):
    proposed_solution: str
    architecture_description: str
    components: list[Component]
    connections: list[Connection]
    design_decisions: list[Decision]
    alternatives: list[str]
    technical_risks: list[str]
    limitations: list[str]
    assumptions: list[str]
    resolved_conflicts: list[str]
    tradeoffs_requiring_approval: list[str]


PriceStatus = Literal["verified", "user_provided", "indicative", "assumed", "unavailable"]


class CostItem(Output):
    category: str
    vendor: str
    product: str
    sku: str = ""
    description: str
    technical_specifications: str
    quantity: float | None
    unit: str
    unit_price: float | None
    currency: str
    price_source: str
    price_status: PriceStatus
    cost_type: Literal["one_time", "recurring"]
    expense_type: Literal["CAPEX", "OPEX"]
    recurrence: Literal["none", "monthly", "annual"]
    is_implementation: bool
    optional: bool
    assumptions: str
    notes: str


class CostOutput(Output):
    items: list[CostItem]
    licensing_assumptions: list[str]
    implementation_cost_assumptions: list[str]
    commercial_assumptions: list[str]
    missing_information: list[str]


class Phase(Output):
    key: str
    name: str
    start_week: int
    duration_weeks: int
    dependencies: list[str]
    activities: list[str]
    deliverables: list[str]
    resources: list[str]


class Milestone(Output):
    name: str
    week: int
    description: str


class Risk(Output):
    risk: str
    impact: Literal["low", "medium", "high"]
    mitigation: str


class PlanOutput(Output):
    summary: str
    phases: list[Phase]
    milestones: list[Milestone]
    resources: list[str]
    risks: list[Risk]
    assumptions: list[str]


class ProposalSection(Output):
    number: int
    title: str
    content: str


class ProposalOutput(Output):
    title: str
    sections: list[ProposalSection]


class Evaluation(Output):
    dimension: Literal[
        "requirement_coverage", "technical_correctness", "source_reliability",
        "completeness", "consistency", "feasibility", "cost_accuracy",
        "traceability", "proposal_quality", "compliance",
    ]
    score: float = Field(ge=0, le=100)
    findings: list[str]
    severity: Literal["none", "low", "medium", "high", "critical"]
    evidence: list[str]
    recommended_correction: str
    responsible_agent: str


class QAOutput(Output):
    summary: str
    evaluations: list[Evaluation]


class ValidationOutput(Output):
    passed: bool
    checks: list[str]
    issues: list[str]
