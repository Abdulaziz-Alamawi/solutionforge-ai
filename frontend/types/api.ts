export interface RecordBase {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface Items<T> {
  items: T[];
}

export interface Message {
  message: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  email_verified: boolean;
  organization_id: string;
  organization_name: string;
  preferences: { default_currency?: string; [key: string]: unknown };
}

export interface AuthConfig {
  registration_enabled: boolean;
  setup_required: boolean;
  email_delivery_configured: boolean;
  require_email_verification: boolean;
}

export interface AuthResponse {
  user: User | null;
  message: string;
}

export interface Domain {
  key: string;
  name: string;
  description: string;
  agents: string[];
}

export interface ProjectFields {
  name: string;
  customer_name: string;
  description: string;
  domain: string;
  additional_domains: string[];
  objectives: string[];
  requirements_text: string;
  constraints: string[];
  currency: string;
}

export interface Project extends ProjectFields, RecordBase {
  owner_id: string;
  organization_id: string;
  status: string;
  archived_at: string | null;
}

export interface ProjectList extends Items<Project> {
  total: number;
}

export interface DocumentRecord extends RecordBase {
  project_id: string | null;
  filename: string;
  file_type: string;
  size_bytes: number;
  category: string;
  status: string;
  error: string | null;
  warnings: unknown[];
  metadata_json: Record<string, unknown>;
}

export interface DocumentList extends Items<DocumentRecord> {
  ocr_available: boolean;
}

export interface DocumentDetail extends DocumentRecord {
  pages: (RecordBase & {
    page_number: number;
    label: string;
    content: string;
    tables: string[][][];
    confidence: string;
    extraction_method: string;
  })[];
}

export interface Quota {
  used: number;
  limit: number;
  remaining: number;
}

export interface Trial {
  plan: string;
  status: string;
  started_at: string | null;
  expires_at: string | null;
  projects: Quota;
  analyses: Quota;
  cost: Quota;
  tokens: Quota;
  restrictions: string[];
}

export type WorkflowMode = "full" | "analysis";

export interface Workflow extends RecordBase {
  project_id: string;
  user_id: string;
  mode: WorkflowMode;
  status: string;
  stage: string;
  progress: number;
  error: string | null;
  error_code: string | null;
  cancel_requested: boolean;
  started_at: string | null;
  completed_at: string | null;
  elapsed_seconds: number;
  execution_count: number;
}

export interface Validation {
  passed: boolean;
  checks: { name: string; passed: boolean; message: string }[];
  issues: string[];
  notes?: string[];
  threshold: number;
}

export interface WorkflowDetail extends Workflow {
  selected_agents: { agent: string; reason: string; task: string }[];
  agent_results: Record<string, Record<string, unknown>>;
  research_limitations: string[];
  revision_history: unknown[];
  validation_results: Validation | null;
}

export interface Estimate {
  estimated_agents: string[];
  estimated_tokens: number;
  estimated_cost_usd: number;
  workflow_cost_limit_usd: number;
  max_revisions: number;
  ai_configured: boolean;
  note: string;
}

export interface Agent {
  key: string;
  name: string;
  responsibility: string;
  stage: string;
  tools: string[];
  success_criteria: unknown;
  enabled: boolean;
  input_schema: unknown;
  output_schema: unknown;
}

export interface Execution extends RecordBase {
  project_id: string;
  workflow_id: string;
  agent: string;
  agent_name?: string;
  project_name?: string;
  task: string;
  status: string;
  attempt: number;
  revision: number;
  output_data?: unknown;
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number;
  progress?: number;
}

export interface Approval extends RecordBase {
  project_id: string;
  project_name?: string;
  workflow_id: string | null;
  kind: string;
  title: string;
  description: string;
  status: string;
  data: Record<string, unknown>;
}

export interface ApprovalDetail extends Approval {
  history: (RecordBase & {
    user_id: string;
    previous_status: string;
    status: string;
    comment: string;
  })[];
}

export interface Activity extends RecordBase {
  user_id: string | null;
  project_id: string | null;
  action: string;
  message: string;
  details: Record<string, unknown>;
}

export interface Notification extends RecordBase {
  project_id: string | null;
  title: string;
  message: string;
  level: string;
  read: boolean;
}
