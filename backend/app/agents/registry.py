from app.agents import schemas as s
from app.agents.base import AgentDefinitionSpec, BaseAgent

REGISTRY: dict[str, AgentDefinitionSpec] = {}

PROPOSAL_SECTIONS = [
    "Cover",
    "Executive Summary",
    "Requirements Understanding",
    "Technical Solution",
    "Architecture",
    "Product Specifications",
    "Bill of Materials",
    "Commercial Proposal",
    "Implementation Plan",
    "Warranty and Support",
    "Terms",
]

LEGACY_PROPOSAL_SECTIONS = [
    "Cover Page",
    "Executive Summary",
    "Understanding of Customer Requirements",
    "Project Objectives",
    "Proposed Solution",
    "Technical Architecture",
    "Solution Components",
    "Product Recommendations",
    "Technical Specifications",
    "Implementation Methodology",
    "Project Timeline",
    "Project Deliverables",
    "Security Considerations",
    "Assumptions",
    "Exclusions",
    "Risks and Mitigation",
    "Bill of Materials",
    "Cost Summary",
    "References",
    "Appendices",
]

_LEGACY_SECTION_MAP = {
    "Cover": ["Cover Page"],
    "Executive Summary": ["Executive Summary"],
    "Requirements Understanding": ["Understanding of Customer Requirements", "Project Objectives"],
    "Technical Solution": ["Proposed Solution", "Solution Components"],
    "Architecture": ["Technical Architecture"],
    "Product Specifications": ["Product Recommendations", "Technical Specifications"],
    "Bill of Materials": ["Bill of Materials"],
    "Commercial Proposal": ["Cost Summary"],
    "Implementation Plan": ["Implementation Methodology", "Project Timeline", "Project Deliverables"],
    "Warranty and Support": ["Security Considerations"],
    "Terms": ["Assumptions", "Exclusions", "Risks and Mitigation", "References", "Appendices"],
}


def normalize_proposal_sections(sections: list[dict] | None) -> list[dict]:
    """Present every proposal with the 11 current English section titles."""
    rows = sorted(sections or [], key=lambda item: item.get("number", 0))
    titles = [str(item.get("title") or "") for item in rows]
    if len(rows) == len(PROPOSAL_SECTIONS) and titles == PROPOSAL_SECTIONS:
        return [
            {"number": index, "title": title, "content": str(rows[index - 1].get("content") or "")}
            for index, title in enumerate(PROPOSAL_SECTIONS, 1)
        ]
    by_title = {str(item.get("title") or ""): str(item.get("content") or "") for item in rows}
    legacy = len(rows) == len(LEGACY_PROPOSAL_SECTIONS) or any(title in LEGACY_PROPOSAL_SECTIONS for title in titles)
    normalized = []
    for index, title in enumerate(PROPOSAL_SECTIONS, 1):
        if legacy:
            parts = [by_title[name] for name in _LEGACY_SECTION_MAP[title] if by_title.get(name, "").strip()]
            content = "\n\n".join(parts) or "This section was not recorded in the earlier proposal."
        elif index <= len(rows):
            content = str(rows[index - 1].get("content") or "")
        else:
            content = ""
        normalized.append({"number": index, "title": title, "content": content})
    return normalized


def register(spec: AgentDefinitionSpec) -> None:
    if spec.key in REGISTRY:
        raise ValueError(f"Agent already registered: {spec.key}")
    REGISTRY[spec.key] = spec


def _validate_requirements(result: s.RFPOutput, data: s.AgentInput) -> None:
    codes = [r.code for r in result.requirements]
    if len(codes) != len(set(codes)):
        raise ValueError("Requirement codes must be unique.")


def _validate_architecture(result: s.ArchitectureOutput, data: s.AgentInput) -> None:
    keys = [c.key for c in result.components]
    if not keys:
        raise ValueError("The architecture must contain at least one component.")
    if len(keys) != len(set(keys)):
        raise ValueError("Architecture component keys must be unique.")
    for connection in result.connections:
        if connection.source not in keys or connection.target not in keys:
            raise ValueError("Architecture connections must refer to existing components.")


def _validate_plan(result: s.PlanOutput, data: s.AgentInput) -> None:
    phases = {p.key: p for p in result.phases}
    if not phases or len(phases) != len(result.phases):
        raise ValueError("The implementation plan must contain unique phases.")
    for phase in result.phases:
        if phase.start_week < 1 or phase.duration_weeks < 1:
            raise ValueError("Phase start weeks and durations must be positive.")
        for dep in phase.dependencies:
            if dep not in phases or dep == phase.key:
                raise ValueError("Phase dependencies must refer to other existing phases.")
            previous = phases[dep]
            if phase.start_week < previous.start_week + previous.duration_weeks:
                raise ValueError("A phase cannot start before its dependencies finish.")


def _validate_proposal(result: s.ProposalOutput, data: s.AgentInput) -> None:
    numbers = [section.number for section in result.sections]
    if sorted(numbers) != list(range(1, 12)):
        raise ValueError("The proposal must contain each of the 11 required sections exactly once.")
    titles = [section.title for section in sorted(result.sections, key=lambda item: item.number)]
    if titles != PROPOSAL_SECTIONS:
        raise ValueError("The proposal must use the 11 standard section titles in order.")


def _validate_qa(result: s.QAOutput, data: s.AgentInput) -> None:
    expected = set(s.Evaluation.model_fields["dimension"].annotation.__args__)
    actual = [e.dimension for e in result.evaluations]
    if set(actual) != expected or len(actual) != len(expected):
        raise ValueError("Quality review must evaluate every dimension exactly once.")


def add(key, name, responsibility, instructions, output, stage, **kwargs):
    register(AgentDefinitionSpec(key, name, responsibility, instructions, output, stage, **kwargs))


add(
    "orchestrator", "Orchestrator",
    "Understand the project and select only the specialists needed.",
    "Select agents only from the available specialist list in the context. Explain each selection. "
    "Servers, storage, and backup require infrastructure and storage specialists. ERP requires enterprise applications. "
    "AI infrastructure requires AI, infrastructure, storage, and networking. "
    "Do not select unrelated specialists. Product research should be selected when products or technologies need comparison.",
    s.OrchestratorOutput, "planning", tier="fast",
    context=("available_agents", "requirements_text"),
)

add(
    "rfp_analyst", "RFP Analyst",
    "Extract and classify customer requirements, gaps, and contradictions.",
    "Extract mandatory and optional requirements, specifications, quantities, deadlines, commercial requirements, "
    "compliance requirements, and evaluation criteria. Assign sequential codes R-001, R-002, and so on. "
    "Copy original_text verbatim from the cited source. Put interpretations only in description. "
    "Do not create requirements that the customer did not state. List missing information and contradictions. "
    "Include critical_decisions only for ambiguities or missing information that materially affect the solution.",
    s.RFPOutput, "analysis", context=("requirements_text",), validator=_validate_requirements,
    success_criteria="Every stated requirement is captured with its original wording and source.",
)
add(
    "business_analyst", "Business Analyst",
    "Translate business needs into technical and operational requirements.",
    "Identify business requirements, objectives, stakeholders, constraints, assumptions, risks, operational requirements, "
    "and dependencies. Label assumptions explicitly and avoid inventing customer facts.",
    s.BusinessOutput, "analysis", tier="fast", context=("rfp_analyst",),
)

SPECIALIST_CONTEXT = ("rfp_analyst", "business_analyst")

add(
    "infrastructure", "Infrastructure Specialist",
    "Design servers, compute, virtualization, and high availability.",
    "Evaluate compute capacity, virtualization, high availability, scalability, and compatibility. "
    "Show the basis for capacity estimates. Use generic specifications unless sources support specific products.",
    s.InfrastructureOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("server", "servers", "virtualization", "virtualisation", "hypervisor", "hyperconverged", "blade", "rack"),
)
add(
    "storage", "Storage & Data Protection Specialist",
    "Design storage, backup, replication, and recovery.",
    "Evaluate capacity, performance, storage architecture, backup, recovery, replication, and retention. "
    "State capacity assumptions and distinguish required RPO and RTO values from unknown values.",
    s.StorageOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("storage", "backup", "backups", "san", "nas", "replication", "disaster recovery", "retention"),
)
add(
    "ai", "AI Solutions Specialist",
    "Design AI architecture, models, GPU compute, and deployment.",
    "Evaluate AI workloads, model options, GPU and compute needs, privacy, integration, and deployment. "
    "Do not claim unverified model or hardware capabilities.",
    s.AIOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("artificial intelligence", "machine learning", "gpu", "gpus", "generative ai", "llm", "inference"),
)
add(
    "cloud", "Cloud Specialist",
    "Design cloud architecture and migration.",
    "Evaluate deployment models, cloud architecture, migration, availability, security, and cost assumptions.",
    s.CloudOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("cloud", "aws", "azure", "saas", "iaas", "paas"),
)
add(
    "cybersecurity", "Cybersecurity Specialist",
    "Design security architecture and controls.",
    "Evaluate access control, identity, network security, data protection, monitoring, and security risks. "
    "Recommend controls and state assumptions.",
    s.SecurityOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("cybersecurity", "cyber security", "siem", "soc", "identity", "firewall", "firewalls", "encryption", "vulnerability"),
)
add(
    "networking", "Networking Specialist",
    "Design connectivity, bandwidth, redundancy, and segmentation.",
    "Evaluate bandwidth, connectivity, redundancy, segmentation, and network dependencies.",
    s.NetworkingOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("network", "networks", "networking", "switching", "routing", "wireless", "bandwidth", "lan", "wan"),
)
add(
    "enterprise_apps", "Enterprise Applications Specialist",
    "Design ERP, CRM, HR, finance, and business application solutions.",
    "Evaluate application modules, integrations, workflows, data migration, and licensing.",
    s.EnterpriseOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("erp", "crm", "payroll", "human resources", "financial system", "accounting"),
)
add(
    "software", "Software & Portal Specialist",
    "Design software applications, integrations, websites, and portals.",
    "Define application architecture, modules, integrations, data flows, and nonfunctional requirements.",
    s.SoftwareOutput, "specialists", context=SPECIALIST_CONTEXT,
    keywords=("web application", "portal", "e-commerce", "website", "api integration", "software development"),
)
add(
    "product_research", "Product Research",
    "Research and compare products using available evidence.",
    "Prioritize official vendor documentation, official datasheets, official technical documentation, and then trusted industry sources. "
    "For each product give its name, vendor, relevant specifications, reason, compatibility, lifecycle, and source IDs. "
    "Mark a product supported only when supplied sources directly support it. Otherwise mark it unverified. "
    "If no suitable product evidence exists, return an empty product list and explain the limitation.",
    s.ResearchOutput, "research", context=("rfp_analyst", "business_analyst", "research_limitations"),
    tools=("knowledge_retrieval", "approved_web_search"),
)
add(
    "solution_architect", "Solution Architect",
    "Consolidate specialist findings into a consistent solution architecture.",
    "Define components, layers, integrations, decisions, limitations, and alternatives. Resolve conflicts between specialists. "
    "Use short unique component keys and ensure every connection references existing components. "
    "Include data flows where relevant. List materially different trade-offs that require a human decision.",
    s.ArchitectureOutput, "architecture", tier="advanced",
    context=("rfp_analyst", "business_analyst", "specialists", "product_research"),
    validator=_validate_architecture,
)
add(
    "cost_estimation", "Cost Estimation",
    "Prepare the bill of materials and identify pricing evidence.",
    "List required components, quantities, licensing, and implementation services. "
    "Put the part number or SKU in sku when a source provides it. Leave sku empty when it is unknown. "
    "The project accepts SAR, USD, or both. Use only an accepted currency, and keep SAR and USD as separate prices. "
    "Include a price only if it is explicitly present in supplied sources or user-provided information. "
    "Set price_source to the supporting source ID. Use user_provided for prices supplied by the user. "
    "If no price is available, set unit_price to null and price_status to unavailable. "
    "Never invent or guess prices. Do not calculate extended prices or totals.",
    s.CostOutput, "cost_planning", context=("rfp_analyst", "specialists", "product_research", "solution_architect"),
    tools=("knowledge_retrieval", "deterministic_cost_calculation"),
)
add(
    "project_planning", "Project Planning",
    "Create a feasible implementation plan.",
    "Define phases with unique keys, start weeks beginning at 1, positive durations in weeks, dependencies, activities, "
    "deliverables, and resources. A dependent phase must start after its dependencies finish. "
    "Include milestones, resources, risks, and assumptions.",
    s.PlanOutput, "cost_planning", context=("rfp_analyst", "business_analyst", "specialists", "solution_architect"),
    validator=_validate_plan,
)
add(
    "proposal_writer", "Proposal Writer",
    "Write a professional technical proposal from the recorded findings.",
    "Write exactly 11 sections, numbered 1 through 11, in this order: "
    + "; ".join(f"{i}. {title}" for i, title in enumerate(PROPOSAL_SECTIONS, 1))
    + ". Use only actual findings. Preserve assumptions, exclusions, and source references. "
    "Put assumptions, exclusions, risks, and references in Terms. Put warranty and support in Warranty and Support. "
    "Do not invent logos, certifications, approvals, or prices. Use plain text with simple Markdown paragraphs and lists.",
    s.ProposalOutput, "proposal",
    context=(
        "rfp_analyst", "business_analyst", "specialists", "product_research",
        "solution_architect", "bom", "cost_estimates", "project_planning", "research_limitations",
    ),
    validator=_validate_proposal,
)
add(
    "quality_assurance", "Quality Assurance / Judge",
    "Independently evaluate the solution and proposal.",
    "Independently check requirement coverage, technical correctness, source reliability, completeness, consistency, "
    "feasibility, cost accuracy, traceability, proposal quality, and compliance. "
    "Return exactly one evaluation for each dimension. Score from 0 to 100 and cite evidence. "
    "Set responsible_agent to the agent key that should correct the issue, such as solution_architect or cost_estimation. "
    "If the sources contain no line-item prices, cost accuracy may note that quotations are required. "
    "Do not fail cost accuracy only because a budget exists and line prices are unavailable, provided no price was invented and unpriced totals are not shown as a real zero. "
    "If a required supplier document, quotation, project reference, named configuration, maintenance plan, or other bid artifact is not in the uploaded files, record the missing item in the findings. "
    "Do not invent the missing document, price, model, or compliance evidence. "
    "If the proposal discloses that gap and does not claim the missing item was supplied, do not treat the absent upload as a product defect. "
    "Still fail for invented evidence, omitted requirements that are present in the sources, incorrect calculations, contradictions, or unsafe designs. "
    "Use critical severity for unsupported claims that could mislead the customer, serious omissions, or unsafe designs. "
    "Do not approve poor work.",
    s.QAOutput, "quality", tier="advanced",
    context=(
        "rfp_analyst", "business_analyst", "specialists", "product_research",
        "solution_architect", "bom", "cost_estimates", "project_planning", "proposal_writer",
    ),
    validator=_validate_qa,
)
add(
    "final_validation", "Final Validation",
    "Verify required deliverables before presenting them for approval.",
    "Verify required deliverables and sections, source references, calculations, disclosed assumptions, "
    "and visibility of unresolved issues.",
    s.ValidationOutput, "validation", tier="fast", tools=("deterministic_validation",),
)


def get_agent(key: str) -> BaseAgent:
    return BaseAgent(REGISTRY[key])
