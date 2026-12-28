from typing import Any

from pydantic import BaseModel, Field


class WorkflowState(BaseModel):
    project_id: str
    user_id: str
    organization_id: str
    project_name: str
    selected_domain: str
    additional_domains: list[str] = Field(default_factory=list)
    description: str = ""
    currency: str = "SAR"
    uploaded_documents: list[dict[str, Any]] = Field(default_factory=list)
    requirements_text: str = ""
    extracted_requirements: list[dict[str, Any]] = Field(default_factory=list)
    business_objectives: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    selected_agents: list[dict[str, str]] = Field(default_factory=list)
    agent_results: dict[str, dict[str, Any]] = Field(default_factory=dict)
    research_sources: list[dict[str, Any]] = Field(default_factory=list)
    product_recommendations: list[dict[str, Any]] = Field(default_factory=list)
    architecture: dict[str, Any] | None = None
    bom: list[dict[str, Any]] = Field(default_factory=list)
    cost_estimates: dict[str, Any] | None = None
    implementation_plan: dict[str, Any] | None = None
    proposal_draft: dict[str, Any] | None = None
    qa_findings: list[dict[str, Any]] = Field(default_factory=list)
    validation_results: dict[str, Any] | None = None
    workflow_status: str = "queued"
    revision_history: list[dict[str, Any]] = Field(default_factory=list)
    usage_information: dict[str, Any] = Field(default_factory=dict)
    mode: str = "full"
    stage: str = "initialization"
    revision: int = 0
    feedback: dict[str, list[str]] = Field(default_factory=dict)
    completed_tasks: list[str] = Field(default_factory=list)
    approved_gates: list[str] = Field(default_factory=list)
    research_limitations: list[str] = Field(default_factory=list)
