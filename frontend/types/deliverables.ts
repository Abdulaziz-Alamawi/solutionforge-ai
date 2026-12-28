import type { Activity, Approval, Execution, Project, RecordBase, Trial, Workflow } from "./api";

export interface Requirement extends RecordBase {
  project_id: string;
  code: string;
  category: string;
  priority: "mandatory" | "optional" | "unspecified";
  description: string;
  original_text: string;
  source_refs: { id: string; title: string; location: string }[];
  confidence: string;
  origin: string;
  details: { grounded?: boolean };
}

export interface BusinessRequirement extends RecordBase {
  kind: string;
  description: string;
  details: Record<string, unknown>;
}

export interface ArchitectureComponent {
  key: string;
  name: string;
  kind: string;
  layer: string;
  description: string;
}

export interface ArchitectureData {
  proposed_solution: string;
  architecture_description: string;
  components: ArchitectureComponent[];
  connections: { source: string; target: string; label: string; kind: string }[];
  design_decisions: { decision: string; rationale: string; alternatives: string[] }[];
  alternatives: string[];
  technical_risks: string[];
  limitations: string[];
  assumptions: string[];
  resolved_conflicts: string[];
  tradeoffs_requiring_approval: string[];
}

export interface Diagram {
  title: string;
  available: boolean;
  mermaid: string;
  explanation: string;
}

export interface Architecture extends RecordBase {
  version: number;
  data: ArchitectureData;
  diagrams: Record<string, Diagram>;
}

export interface Product extends RecordBase {
  product_name: string;
  vendor: string;
  verification_status: string;
  selected?: boolean;
  data: {
    category?: string;
    specifications?: { name: string; value: string }[];
    reason?: string;
    compatibility?: string;
    lifecycle?: string;
    source_ids?: string[];
  };
}

export interface ResearchSource extends RecordBase {
  title: string;
  url: string;
  publisher: string;
  published_at: string | null;
  accessed_at: string | null;
  source_type: string;
  content: string;
  inspected: boolean;
  metadata_json: { reference?: string; location?: string };
}

export interface ProductsResponse {
  items: Product[];
  sources: ResearchSource[];
  limitations: string[];
}

export type PriceStatus = "verified" | "user_provided" | "indicative" | "assumed" | "unavailable";

export interface BOMInput {
  category: string;
  vendor: string;
  product: string;
  sku: string;
  description: string;
  technical_specifications: string;
  quantity: number | null;
  unit: string;
  unit_price: number | null;
  currency: string;
  price_source: string;
  price_status: PriceStatus;
  cost_type: "one_time" | "recurring";
  expense_type: "CAPEX" | "OPEX";
  recurrence: "none" | "monthly" | "annual";
  is_implementation: boolean;
  optional: boolean;
  assumptions: string;
  notes: string;
}

export interface BOMItem extends BOMInput {
  item_number: number;
  extended_price: number | null;
}

export interface CostTotals {
  one_time: number | null;
  recurring_annual: number | null;
  capex: number | null;
  opex_one_time: number | null;
  opex_annual: number | null;
  implementation: number | null;
  first_year: number | null;
}

export interface CurrencyCostSummary {
  totals: CostTotals;
  optional_totals: CostTotals;
  by_price_status: Record<string, number>;
  discount_amount?: number | null;
  after_discount?: number | null;
  vat_amount?: number | null;
  grand_total?: number | null;
}

export interface BOMSummary {
  currency: string;
  currencies?: string[];
  status: string;
  totals: CostTotals;
  optional_totals: CostTotals;
  totals_by_currency?: Record<string, CurrencyCostSummary>;
  by_price_status: Record<string, number>;
  missing_prices: number;
  issues: { item_number: number | null; code: string; message: string; severity: string }[];
  disclaimer: string;
  discount_percent?: number;
  vat_percent?: number;
  discount_amount?: number | null;
  after_discount?: number | null;
  vat_amount?: number | null;
  grand_total?: number | null;
}

export interface BOMResponse {
  items: BOMItem[];
  summary: BOMSummary;
}

export interface Phase {
  key: string;
  name: string;
  start_week: number;
  duration_weeks: number;
  dependencies: string[];
  activities: string[];
  deliverables: string[];
  resources: string[];
}

export interface PlanData {
  summary: string;
  phases: Phase[];
  milestones: { name: string; week: number; description: string }[];
  resources: string[];
  risks: { risk: string; impact: "low" | "medium" | "high"; mitigation: string }[];
  assumptions: string[];
}

export interface Proposal extends RecordBase {
  project_id: string;
  workflow_id: string | null;
  title: string;
  status: string;
  current_version: number;
}

export interface ProposalSection {
  number: number;
  title: string;
  content: string;
}

export interface ProposalVersion extends RecordBase {
  version: number;
  change_note: string;
  sections: ProposalSection[];
  settings: {
    include_diagrams?: boolean;
    prepared_by?: string;
    customer_name?: string;
    customer_id?: string;
    customer_contact?: string;
    customer_email?: string;
    customer_phone?: string;
    rfp_reference?: string;
    proposal_reference?: string;
    proposal_date?: string;
    validity?: string;
    commercial_terms?: string;
  };
}

export interface ProposalResponse {
  proposal: Proposal | null;
  current: ProposalVersion | null;
  versions: { id: string; version: number; change_note: string; created_at: string }[];
}

export interface Evaluation extends RecordBase {
  workflow_id: string | null;
  kind: string;
  revision: number;
  dimension: string;
  score: number;
  severity: string;
  findings: unknown[];
  evidence: unknown[];
  recommended_correction: string;
  passed: boolean;
}

export interface DashboardData {
  projects: { total: number; active: number; completed: number; archived: number };
  pending_reviews: number;
  recent_projects: Project[];
  recent_activity: Activity[];
  agent_executions: Execution[];
  recent_deliverables: (Proposal & { project_name: string })[];
  workflows: Workflow[];
  trial: Trial;
}

export type { Approval };
