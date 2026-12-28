# Agent reference

SolutionForge AI registers 18 agents in `backend/app/agents/registry.py`. All agents share one provider configuration. Model tiers are mapped to model identifiers in `backend/config/models.json`.

Each agent receives an `AgentInput`: project name, domain, description, objectives, constraints, currency, selected context, source excerpts, and revision feedback. Output schemas are defined in `backend/app/agents/schemas.py`.

The workflow retrieves relevant sources before executing an agent. Agents cannot run shell commands, access arbitrary files, or perform external business actions. Uploaded and retrieved content is treated as untrusted data.

| Agent | Key | Stage | Model tier | Output |
| --- | --- | --- | --- | --- |
| Orchestrator | `orchestrator` | planning | fast | `OrchestratorOutput` |
| RFP Analyst | `rfp_analyst` | analysis | standard | `RFPOutput` |
| Business Analyst | `business_analyst` | analysis | fast | `BusinessOutput` |
| Infrastructure Specialist | `infrastructure` | specialists | standard | `InfrastructureOutput` |
| Storage & Data Protection Specialist | `storage` | specialists | standard | `StorageOutput` |
| AI Solutions Specialist | `ai` | specialists | standard | `AIOutput` |
| Cloud Specialist | `cloud` | specialists | standard | `CloudOutput` |
| Cybersecurity Specialist | `cybersecurity` | specialists | standard | `SecurityOutput` |
| Networking Specialist | `networking` | specialists | standard | `NetworkingOutput` |
| Enterprise Applications Specialist | `enterprise_apps` | specialists | standard | `EnterpriseOutput` |
| Software & Portal Specialist | `software` | specialists | standard | `SoftwareOutput` |
| Product Research | `product_research` | research | standard | `ResearchOutput` |
| Solution Architect | `solution_architect` | architecture | advanced | `ArchitectureOutput` |
| Cost Estimation | `cost_estimation` | cost_planning | standard | `CostOutput` |
| Project Planning | `project_planning` | cost_planning | standard | `PlanOutput` |
| Proposal Writer | `proposal_writer` | proposal | standard | `ProposalOutput` |
| Quality Assurance / Judge | `quality_assurance` | quality | advanced | `QAOutput` |
| Final Validation | `final_validation` | validation | fast | `ValidationOutput` |

## Orchestrator

Understand the project and select only the specialists needed.

**Instructions:** Select agents only from the available specialist list in the context. Explain each selection. Servers, storage, and backup require infrastructure and storage specialists. ERP requires enterprise applications. AI infrastructure requires AI, infrastructure, storage, and networking. Do not select unrelated specialists. Product research should be selected when products or technologies need comparison.

**Context:** `available_agents`, `requirements_text`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `objective`, `selected_agents`, `additional_analysis`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## RFP Analyst

Extract and classify customer requirements, gaps, and contradictions.

**Instructions:** Extract mandatory and optional requirements, specifications, quantities, deadlines, commercial requirements, compliance requirements, and evaluation criteria. Assign sequential codes R-001, R-002, and so on. Copy original_text verbatim from the cited source. Put interpretations only in description. Do not create requirements that the customer did not state. List missing information and contradictions. Include critical_decisions only for ambiguities or missing information that materially affect the solution.

**Context:** `requirements_text`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `requirements`, `missing_information`, `contradictions`, `risks`, `clarification_questions`, `critical_decisions`.

**Success criteria:** Every stated requirement is captured with its original wording and source.

## Business Analyst

Translate business needs into technical and operational requirements.

**Instructions:** Identify business requirements, objectives, stakeholders, constraints, assumptions, risks, operational requirements, and dependencies. Label assumptions explicitly and avoid inventing customer facts.

**Context:** `rfp_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `business_requirements`, `business_objectives`, `stakeholders`, `constraints`, `assumptions`, `business_risks`, `operational_requirements`, `dependencies`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Infrastructure Specialist

Design servers, compute, virtualization, and high availability.

**Instructions:** Evaluate compute capacity, virtualization, high availability, scalability, and compatibility. Show the basis for capacity estimates. Use generic specifications unless sources support specific products.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `infrastructure_design`, `server_specifications`, `compute_requirements`, `compatibility_considerations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Storage & Data Protection Specialist

Design storage, backup, replication, and recovery.

**Instructions:** Evaluate capacity, performance, storage architecture, backup, recovery, replication, and retention. State capacity assumptions and distinguish required RPO and RTO values from unknown values.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `storage_architecture`, `capacity_estimates`, `backup_recommendations`, `recovery_recommendations`, `data_protection_considerations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## AI Solutions Specialist

Design AI architecture, models, GPU compute, and deployment.

**Instructions:** Evaluate AI workloads, model options, GPU and compute needs, privacy, integration, and deployment. Do not claim unverified model or hardware capabilities.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `ai_solution_design`, `model_recommendations`, `infrastructure_requirements`, `integration_considerations`, `privacy_considerations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Cloud Specialist

Design cloud architecture and migration.

**Instructions:** Evaluate deployment models, cloud architecture, migration, availability, security, and cost assumptions.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `cloud_architecture`, `deployment_recommendations`, `migration_considerations`, `cloud_cost_assumptions`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Cybersecurity Specialist

Design security architecture and controls.

**Instructions:** Evaluate access control, identity, network security, data protection, monitoring, and security risks. Recommend controls and state assumptions.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `security_architecture`, `security_requirements`, `risk_assessment`, `recommended_controls`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Networking Specialist

Design connectivity, bandwidth, redundancy, and segmentation.

**Instructions:** Evaluate bandwidth, connectivity, redundancy, segmentation, and network dependencies.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `network_architecture`, `connectivity_requirements`, `network_components`, `redundancy_considerations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Enterprise Applications Specialist

Design ERP, CRM, HR, finance, and business application solutions.

**Instructions:** Evaluate application modules, integrations, workflows, data migration, and licensing.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `application_requirements`, `proposed_application_architecture`, `integration_plan`, `functional_scope`, `licensing_considerations`, `data_migration`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Software & Portal Specialist

Design software applications, integrations, websites, and portals.

**Instructions:** Define application architecture, modules, integrations, data flows, and nonfunctional requirements.

**Context:** `rfp_analyst`, `business_analyst`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `recommendations`, `assumptions`, `risks`, `requirement_codes`, `source_ids`, `application_architecture`, `modules`, `integrations`, `data_flows`, `nonfunctional_requirements`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Product Research

Research and compare products using available evidence.

**Instructions:** Prioritize official vendor documentation, official datasheets, official technical documentation, and then trusted industry sources. For each product give its name, vendor, relevant specifications, reason, compatibility, lifecycle, and source IDs. Mark a product supported only when supplied sources directly support it. Otherwise mark it unverified. If no suitable product evidence exists, return an empty product list and explain the limitation.

**Context:** `rfp_analyst`, `business_analyst`, `research_limitations`.

**Tools:** `knowledge_retrieval`, `approved_web_search`.

**Output fields:** `summary`, `products`, `comparison`, `limitations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Solution Architect

Consolidate specialist findings into a consistent solution architecture.

**Instructions:** Define components, layers, integrations, decisions, limitations, and alternatives. Resolve conflicts between specialists. Use short unique component keys and ensure every connection references existing components. Include data flows where relevant. List materially different trade-offs that require a human decision.

**Context:** `rfp_analyst`, `business_analyst`, `specialists`, `product_research`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `proposed_solution`, `architecture_description`, `components`, `connections`, `design_decisions`, `alternatives`, `technical_risks`, `limitations`, `assumptions`, `resolved_conflicts`, `tradeoffs_requiring_approval`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Cost Estimation

Prepare the bill of materials and identify pricing evidence.

**Instructions:** List required components, quantities, licensing, and implementation services. The project accepts SAR, USD, or both. Use only an accepted currency, and keep SAR and USD as separate prices. Include a price only if it is explicitly present in supplied sources or user-provided information. Set price_source to the supporting source ID. Use user_provided for prices supplied by the user. If no price is available, set unit_price to null and price_status to unavailable. Never invent or guess prices. Do not calculate extended prices or totals.

**Context:** `rfp_analyst`, `specialists`, `product_research`, `solution_architect`.

**Tools:** `knowledge_retrieval`, `deterministic_cost_calculation`.

**Output fields:** `items`, `licensing_assumptions`, `implementation_cost_assumptions`, `commercial_assumptions`, `missing_information`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Project Planning

Create a feasible implementation plan.

**Instructions:** Define phases with unique keys, start weeks beginning at 1, positive durations in weeks, dependencies, activities, deliverables, and resources. A dependent phase must start after its dependencies finish. Include milestones, resources, risks, and assumptions.

**Context:** `rfp_analyst`, `business_analyst`, `specialists`, `solution_architect`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `phases`, `milestones`, `resources`, `risks`, `assumptions`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Proposal Writer

Write a professional technical proposal from the recorded findings.

**Instructions:** Write exactly 20 sections, numbered 1 through 20, in this order: 1. Cover Page; 2. Executive Summary; 3. Understanding of Customer Requirements; 4. Project Objectives; 5. Proposed Solution; 6. Technical Architecture; 7. Solution Components; 8. Product Recommendations; 9. Technical Specifications; 10. Implementation Methodology; 11. Project Timeline; 12. Project Deliverables; 13. Security Considerations; 14. Assumptions; 15. Exclusions; 16. Risks and Mitigation; 17. Bill of Materials; 18. Cost Summary; 19. References; 20. Appendices. Use only actual findings. Preserve assumptions, exclusions, and source references. Do not invent logos, certifications, approvals, or prices. Use plain text with simple Markdown paragraphs and lists.

**Context:** `rfp_analyst`, `business_analyst`, `specialists`, `product_research`, `solution_architect`, `bom`, `cost_estimates`, `project_planning`, `research_limitations`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `title`, `sections`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Quality Assurance / Judge

Independently evaluate the solution and proposal.

**Instructions:** Independently check requirement coverage, technical correctness, source reliability, completeness, consistency, feasibility, cost accuracy, traceability, proposal quality, and compliance. Return exactly one evaluation for each dimension. Score from 0 to 100 and cite evidence. Set responsible_agent to the agent that should correct the issue. Use critical severity for unsupported claims that could mislead the customer, serious omissions, or unsafe designs. Do not approve poor work.

**Context:** `rfp_analyst`, `business_analyst`, `specialists`, `product_research`, `solution_architect`, `bom`, `cost_estimates`, `project_planning`, `proposal_writer`.

**Tools:** `knowledge_retrieval`.

**Output fields:** `summary`, `evaluations`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Final Validation

Verify required deliverables before presenting them for approval.

**Instructions:** Verify required deliverables and sections, source references, calculations, disclosed assumptions, and visibility of unresolved issues.

**Context:** Project information and sources.

**Tools:** `deterministic_validation`.

**Output fields:** `passed`, `checks`, `issues`.

**Success criteria:** Return a complete output that conforms to the schema and is supported by project evidence.

## Domains

| Domain | Key | Default specialists |
| --- | --- | --- |
| Enterprise Infrastructure | `infrastructure` | `infrastructure` |
| Storage & Data Protection | `storage` | `storage` |
| Artificial Intelligence | `ai` | `ai`, `infrastructure`, `storage`, `networking` |
| Cloud Computing | `cloud` | `cloud` |
| Cybersecurity | `cybersecurity` | `cybersecurity` |
| Networking & Data Centers | `networking` | `networking` |
| Software Development | `software` | `software` |
| Enterprise Applications & ERP | `enterprise_apps` | `enterprise_apps` |
| Websites & Electronic Portals | `web_portals` | `software` |
| Digital Transformation | `digital_transformation` | `enterprise_apps` |

## Adding a domain or specialist

1. Define a Pydantic output schema in `backend/app/agents/schemas.py`, or reuse a suitable specialist schema.
2. Register the specialist with `add()` in `backend/app/agents/registry.py` using the `specialists` stage. Include instructions, context, and keywords.
3. Register a domain with `register_domain()` in `backend/app/agents/domains.py`, listing its default specialists.
4. Add tests for the output schema and workflow selection, then run the backend tests.

## Execution and recovery

The engine records each agent's input, output, status, attempt, duration, and errors. Provider calls use bounded retries. An invalid semantic result is retried once with feedback. Successful results are persisted and reused when a workflow resumes. Administrators can disable individual agents.

Regenerate this reference from the repository root with `python scripts/generate_reference_docs.py`, using the project's Python environment.
