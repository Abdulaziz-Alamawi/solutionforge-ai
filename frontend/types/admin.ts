import type { RecordBase, Trial } from "./api";

export interface PlatformConfig {
  registration_enabled: boolean;
  ai_paused: boolean;
  trial_days: number;
  trial_projects: number;
  trial_analyses: number;
  workflow_cost_limit_usd: number;
  project_cost_limit_usd: number;
  user_cost_limit_usd: number;
  global_cost_limit_usd: number;
  global_daily_cost_limit_usd: number;
  user_token_limit: number;
  max_revisions: number;
  max_agent_executions: number;
  max_workflow_seconds: number;
  qa_min_score: number;
}

export interface AdminUser extends RecordBase {
  email: string;
  full_name: string;
  role: string;
  status: string;
  email_verified: boolean;
  organization_id: string;
  last_login_at: string | null;
  trial: Trial;
}

export interface AdminDashboard {
  users: { total: number; active: number; suspended: number; trial: number; expired_trials: number };
  projects: { total: number; active: number; completed: number };
  analyses: number;
  ai: { calls: number; tokens: number; estimated_cost_usd: number };
  failed_workflows: { id: string; user_id: string; stage: string; error_code: string | null; created_at: string }[];
  recent_registrations: { id: string; email: string; full_name: string; created_at: string }[];
  system_errors: (RecordBase & { source: string; message: string; details: Record<string, unknown> })[];
  activity: { id: string; user_id: string | null; action: string; created_at: string }[];
  settings: PlatformConfig;
}

export interface AdminUsage {
  items: {
    user_id: string;
    email: string;
    calls: number;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
  }[];
  daily: { date: string; calls: number; estimated_cost_usd: number }[];
}

export interface SystemHealth {
  status: string;
  database: string;
  pgvector: boolean;
  storage: { backend: string; available: boolean };
  ai_configured: boolean;
  research_configured: boolean;
  ocr_available: boolean;
  email_configured: boolean;
  running_workflows: number;
  queued_workflows: number;
}

export interface AuditLog extends RecordBase {
  admin_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
}

export interface UsageData {
  trial: Trial;
  limits: {
    workflow_cost_limit_usd: number;
    project_cost_limit_usd: number;
    max_agent_executions: number;
    max_workflow_seconds: number;
  };
  by_project: {
    project_id: string | null;
    project_name: string;
    tokens: number;
    estimated_cost_usd: number;
    calls: number;
  }[];
  notice: string;
}

export interface ModelUsage extends RecordBase {
  project_id: string | null;
  workflow_id: string | null;
  agent: string;
  provider: string;
  model: string;
  operation: string;
  status: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  duration_ms: number;
  error: string | null;
}

export interface UsageHistory {
  items: ModelUsage[];
  quota_events: (RecordBase & { project_id: string | null; kind: string; quantity: number })[];
}
