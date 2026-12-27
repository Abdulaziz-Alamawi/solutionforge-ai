# Database reference

PostgreSQL stores application records and pgvector embeddings. Uploaded files are stored separately. Alembic migrations are in `backend/migrations/versions`; apply them with `python scripts/dev.py migrate` from the repository root.

The schema contains 40 tables. Each user belongs to an organization, and each project records its owner and organization.

## `agent_definitions`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `key` | `VARCHAR(80)` | No | Unique |
| `name` | `VARCHAR(200)` | No |  |
| `responsibility` | `TEXT` | No |  |
| `enabled` | `BOOLEAN` | No |  |
| `version` | `VARCHAR(20)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_agent_definitions_key`.

## `organizations`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `name` | `VARCHAR(200)` | No |  |
| `plan` | `VARCHAR(40)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

## `platform_settings`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `key` | `VARCHAR(100)` | No | Unique |
| `value` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_platform_settings_key`.

## `rate_limit_buckets`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `key` | `VARCHAR(200)` | No | Unique |
| `window_start` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `count` | `INTEGER` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_rate_limit_buckets_key`.

## `system_errors`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `source` | `VARCHAR(100)` | No |  |
| `message` | `TEXT` | No |  |
| `details` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

## `users`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `email` | `VARCHAR(320)` | No | Unique |
| `full_name` | `VARCHAR(200)` | No |  |
| `password_hash` | `VARCHAR(500)` | No |  |
| `role` | `VARCHAR(20)` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `email_verified` | `BOOLEAN` | No |  |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `last_login_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `preferences` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_users_email`, `ix_users_organization_id`, `ix_users_role`, `ix_users_status`.

## `administrator_audit_logs`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `admin_id` | `VARCHAR(36)` | Yes | `users.id` (on delete SET NULL) |
| `action` | `VARCHAR(100)` | No |  |
| `target_type` | `VARCHAR(60)` | No |  |
| `target_id` | `VARCHAR(100)` | No |  |
| `details` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_administrator_audit_logs_action`, `ix_administrator_audit_logs_admin_id`.

## `auth_tokens`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `purpose` | `VARCHAR(30)` | No |  |
| `token_hash` | `VARCHAR(64)` | No | Unique |
| `expires_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `used_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_auth_tokens_token_hash`.

Indexes: `ix_auth_tokens_user_id`.

## `organization_members`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `role` | `VARCHAR(20)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_organization_members_organization_id`.

Indexes: `ix_organization_members_organization_id`, `ix_organization_members_user_id`.

## `projects`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `owner_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `name` | `VARCHAR(200)` | No |  |
| `customer_name` | `VARCHAR(200)` | No |  |
| `description` | `TEXT` | No |  |
| `domain` | `VARCHAR(80)` | No |  |
| `additional_domains` | `JSONB` | No |  |
| `objectives` | `JSONB` | No |  |
| `requirements_text` | `TEXT` | No |  |
| `constraints` | `JSONB` | No |  |
| `currency` | `VARCHAR(3)` | No |  |
| `status` | `VARCHAR(40)` | No |  |
| `archived_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `idempotency_key` | `VARCHAR(100)` | Yes |  |
| `options` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_projects_owner_id`.

Indexes: `ix_projects_domain`, `ix_projects_organization_id`, `ix_projects_owner_id`, `ix_projects_status`.

## `research_cache`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `owner_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `cache_key` | `VARCHAR(64)` | No |  |
| `data` | `JSONB` | No |  |
| `expires_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_research_cache_organization_id`.

Indexes: `ix_research_cache_organization_id`, `ix_research_cache_owner_id`.

## `sessions`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `token_hash` | `VARCHAR(64)` | No | Unique |
| `expires_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `revoked_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `user_agent` | `VARCHAR(300)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_sessions_token_hash`.

Indexes: `ix_sessions_expires_at`, `ix_sessions_user_id`.

## `usage_quotas`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `kind` | `VARCHAR(40)` | No |  |
| `limit` | `NUMERIC(18, 6)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_usage_quotas_user_id`.

Indexes: `ix_usage_quotas_user_id`.

## `user_trials`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE), Unique |
| `status` | `VARCHAR(20)` | No |  |
| `started_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `expires_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_user_trials_user_id`.

Indexes: `ix_user_trials_expires_at`, `ix_user_trials_status`.

## `activity_logs`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | Yes | `users.id` (on delete SET NULL) |
| `organization_id` | `VARCHAR(36)` | Yes | `organizations.id` (on delete SET NULL) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete SET NULL) |
| `action` | `VARCHAR(100)` | No |  |
| `message` | `VARCHAR(1000)` | No |  |
| `details` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_activity_logs_action`, `ix_activity_logs_organization_id`, `ix_activity_logs_project_id`, `ix_activity_logs_user_id`.

## `bom_items`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `item_number` | `INTEGER` | No |  |
| `category` | `VARCHAR(100)` | No |  |
| `vendor` | `VARCHAR(300)` | No |  |
| `product` | `VARCHAR(300)` | No |  |
| `description` | `TEXT` | No |  |
| `technical_specifications` | `TEXT` | No |  |
| `quantity` | `NUMERIC(18, 4)` | Yes |  |
| `unit` | `VARCHAR(40)` | No |  |
| `unit_price` | `NUMERIC(18, 4)` | Yes |  |
| `currency` | `VARCHAR(3)` | No |  |
| `extended_price` | `NUMERIC(20, 2)` | Yes |  |
| `price_source` | `TEXT` | No |  |
| `price_status` | `VARCHAR(40)` | No |  |
| `cost_type` | `VARCHAR(20)` | No |  |
| `expense_type` | `VARCHAR(20)` | No |  |
| `recurrence` | `VARCHAR(20)` | No |  |
| `is_implementation` | `BOOLEAN` | No |  |
| `optional` | `BOOLEAN` | No |  |
| `assumptions` | `TEXT` | No |  |
| `notes` | `TEXT` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_bom_items_project_id`.

## `notifications`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete CASCADE) |
| `title` | `VARCHAR(200)` | No |  |
| `message` | `TEXT` | No |  |
| `level` | `VARCHAR(20)` | No |  |
| `read` | `BOOLEAN` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_notifications_project_id`, `ix_notifications_read`, `ix_notifications_user_id`.

## `project_members`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `role` | `VARCHAR(20)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_project_members_project_id`.

Indexes: `ix_project_members_project_id`, `ix_project_members_user_id`.

## `uploaded_documents`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `owner_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete CASCADE) |
| `filename` | `VARCHAR(255)` | No |  |
| `file_type` | `VARCHAR(10)` | No |  |
| `size_bytes` | `INTEGER` | No |  |
| `sha256` | `VARCHAR(64)` | No |  |
| `storage_key` | `VARCHAR(500)` | No | Unique |
| `category` | `VARCHAR(40)` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `error` | `TEXT` | Yes |  |
| `warnings` | `JSONB` | No |  |
| `metadata_json` | `JSONB` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_uploaded_documents_storage_key`.

Indexes: `ix_uploaded_documents_organization_id`, `ix_uploaded_documents_owner_id`, `ix_uploaded_documents_project_id`, `ix_uploaded_documents_sha256`, `ix_uploaded_documents_status`.

## `usage_records`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete SET NULL) |
| `kind` | `VARCHAR(40)` | No |  |
| `reference_id` | `VARCHAR(36)` | No |  |
| `quantity` | `INTEGER` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_usage_records_kind`.

Indexes: `ix_usage_records_kind`, `ix_usage_records_organization_id`, `ix_usage_records_project_id`, `ix_usage_records_user_id`.

## `workflow_runs`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `mode` | `VARCHAR(30)` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `stage` | `VARCHAR(60)` | No |  |
| `progress` | `INTEGER` | No |  |
| `idempotency_key` | `VARCHAR(100)` | No |  |
| `state` | `JSONB` | No |  |
| `error` | `TEXT` | Yes |  |
| `error_code` | `VARCHAR(60)` | Yes |  |
| `cancel_requested` | `BOOLEAN` | No |  |
| `started_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `completed_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `elapsed_seconds` | `INTEGER` | No |  |
| `execution_count` | `INTEGER` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_workflow_runs_user_id`.

Indexes: `ix_workflow_runs_organization_id`, `ix_workflow_runs_project_id`, `ix_workflow_runs_status`, `ix_workflow_runs_user_id`, `uq_workflow_active_project`.

## `agent_executions`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | No | `workflow_runs.id` (on delete CASCADE) |
| `agent` | `VARCHAR(80)` | No |  |
| `task` | `TEXT` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `attempt` | `INTEGER` | No |  |
| `revision` | `INTEGER` | No |  |
| `input_data` | `JSONB` | No |  |
| `output_data` | `JSONB` | Yes |  |
| `error` | `TEXT` | Yes |  |
| `started_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `completed_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `duration_ms` | `INTEGER` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_agent_executions_agent`, `ix_agent_executions_project_id`, `ix_agent_executions_status`, `ix_agent_executions_workflow_id`.

## `approval_requests`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `kind` | `VARCHAR(60)` | No |  |
| `title` | `VARCHAR(300)` | No |  |
| `description` | `TEXT` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `data` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_approval_requests_project_id`, `ix_approval_requests_status`, `ix_approval_requests_workflow_id`.

## `business_requirements`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `kind` | `VARCHAR(40)` | No |  |
| `description` | `TEXT` | No |  |
| `details` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_business_requirements_project_id`, `ix_business_requirements_workflow_id`.

## `cost_estimates`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `data` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_cost_estimates_project_id`, `ix_cost_estimates_workflow_id`.

## `document_chunks`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `owner_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete CASCADE) |
| `document_id` | `VARCHAR(36)` | Yes | `uploaded_documents.id` (on delete CASCADE) |
| `source_type` | `VARCHAR(40)` | No |  |
| `source_id` | `VARCHAR(100)` | No |  |
| `chunk_index` | `INTEGER` | No |  |
| `content` | `TEXT` | No |  |
| `metadata_json` | `JSONB` | No |  |
| `embedding` | `VECTOR(1536)` | Yes |  |
| `embedding_model` | `VARCHAR(120)` | Yes |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_document_chunks_document_id`, `ix_document_chunks_organization_id`, `ix_document_chunks_owner_id`, `ix_document_chunks_project_id`, `ix_document_chunks_source_id`, `ix_document_chunks_source_type`.

## `document_pages`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `document_id` | `VARCHAR(36)` | No | `uploaded_documents.id` (on delete CASCADE) |
| `page_number` | `INTEGER` | No |  |
| `label` | `VARCHAR(200)` | No |  |
| `content` | `TEXT` | No |  |
| `tables` | `JSONB` | No |  |
| `confidence` | `VARCHAR(20)` | No |  |
| `extraction_method` | `VARCHAR(30)` | No |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_document_pages_document_id`.

Indexes: `ix_document_pages_document_id`.

## `extracted_requirements`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `code` | `VARCHAR(30)` | No |  |
| `category` | `VARCHAR(60)` | No |  |
| `priority` | `VARCHAR(30)` | No |  |
| `description` | `TEXT` | No |  |
| `original_text` | `TEXT` | No |  |
| `source_refs` | `JSONB` | No |  |
| `confidence` | `VARCHAR(20)` | No |  |
| `origin` | `VARCHAR(30)` | No |  |
| `details` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_extracted_requirements_project_id`, `ix_extracted_requirements_workflow_id`.

## `implementation_plans`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `data` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_implementation_plans_project_id`, `ix_implementation_plans_workflow_id`.

## `model_usage_records`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `organization_id` | `VARCHAR(36)` | No | `organizations.id` (on delete CASCADE) |
| `project_id` | `VARCHAR(36)` | Yes | `projects.id` (on delete SET NULL) |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete SET NULL) |
| `agent` | `VARCHAR(80)` | No |  |
| `provider` | `VARCHAR(40)` | No |  |
| `model` | `VARCHAR(120)` | No |  |
| `operation` | `VARCHAR(30)` | No |  |
| `status` | `VARCHAR(20)` | No |  |
| `input_tokens` | `INTEGER` | No |  |
| `output_tokens` | `INTEGER` | No |  |
| `reserved_tokens` | `INTEGER` | No |  |
| `estimated_cost_usd` | `NUMERIC(18, 8)` | No |  |
| `duration_ms` | `INTEGER` | No |  |
| `error` | `TEXT` | Yes |  |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_model_usage_records_organization_id`, `ix_model_usage_records_project_id`, `ix_model_usage_records_status`, `ix_model_usage_records_user_id`, `ix_model_usage_records_workflow_id`.

## `product_recommendations`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `product_name` | `VARCHAR(300)` | No |  |
| `vendor` | `VARCHAR(300)` | No |  |
| `verification_status` | `VARCHAR(40)` | No |  |
| `data` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_product_recommendations_project_id`, `ix_product_recommendations_workflow_id`.

## `proposals`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `title` | `VARCHAR(300)` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `current_version` | `INTEGER` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_proposals_project_id`, `ix_proposals_workflow_id`.

## `qa_evaluations`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `kind` | `VARCHAR(30)` | No |  |
| `revision` | `INTEGER` | No |  |
| `dimension` | `VARCHAR(100)` | No |  |
| `score` | `NUMERIC(5, 2)` | No |  |
| `severity` | `VARCHAR(20)` | No |  |
| `findings` | `JSONB` | No |  |
| `evidence` | `JSONB` | No |  |
| `recommended_correction` | `TEXT` | No |  |
| `passed` | `BOOLEAN` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_qa_evaluations_project_id`, `ix_qa_evaluations_workflow_id`.

## `research_sources`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `title` | `VARCHAR(500)` | No |  |
| `url` | `TEXT` | No |  |
| `publisher` | `VARCHAR(300)` | No |  |
| `published_at` | `VARCHAR(100)` | Yes |  |
| `accessed_at` | `TIMESTAMP WITH TIME ZONE` | Yes |  |
| `source_type` | `VARCHAR(40)` | No |  |
| `content` | `TEXT` | No |  |
| `inspected` | `BOOLEAN` | No |  |
| `metadata_json` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_research_sources_project_id`, `ix_research_sources_workflow_id`.

## `solution_architectures`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | Yes | `workflow_runs.id` (on delete CASCADE) |
| `version` | `INTEGER` | No |  |
| `data` | `JSONB` | No |  |
| `diagrams` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_solution_architectures_project_id`, `ix_solution_architectures_workflow_id`.

## `workflow_checkpoints`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `workflow_id` | `VARCHAR(36)` | No | `workflow_runs.id` (on delete CASCADE) |
| `thread_id` | `VARCHAR(100)` | No |  |
| `namespace` | `VARCHAR(200)` | No |  |
| `checkpoint_id` | `VARCHAR(100)` | No |  |
| `parent_id` | `VARCHAR(100)` | Yes |  |
| `data` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_workflow_checkpoints_workflow_id`.

Indexes: `ix_workflow_checkpoints_project_id`, `ix_workflow_checkpoints_thread_id`, `ix_workflow_checkpoints_workflow_id`.

## `approval_history`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `approval_id` | `VARCHAR(36)` | No | `approval_requests.id` (on delete CASCADE) |
| `user_id` | `VARCHAR(36)` | No | `users.id` (on delete CASCADE) |
| `previous_status` | `VARCHAR(30)` | No |  |
| `status` | `VARCHAR(30)` | No |  |
| `comment` | `TEXT` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_approval_history_approval_id`, `ix_approval_history_project_id`, `ix_approval_history_user_id`.

## `architecture_components`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `architecture_id` | `VARCHAR(36)` | No | `solution_architectures.id` (on delete CASCADE) |
| `key` | `VARCHAR(80)` | No |  |
| `name` | `VARCHAR(300)` | No |  |
| `kind` | `VARCHAR(60)` | No |  |
| `layer` | `VARCHAR(100)` | No |  |
| `description` | `TEXT` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_architecture_components_architecture_id`.

Indexes: `ix_architecture_components_architecture_id`, `ix_architecture_components_project_id`.

## `project_milestones`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `plan_id` | `VARCHAR(36)` | No | `implementation_plans.id` (on delete CASCADE) |
| `name` | `VARCHAR(300)` | No |  |
| `week` | `INTEGER` | No |  |
| `description` | `TEXT` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Indexes: `ix_project_milestones_plan_id`, `ix_project_milestones_project_id`.

## `proposal_versions`

| Column | Type | Nullable | Keys and references |
| --- | --- | --- | --- |
| `proposal_id` | `VARCHAR(36)` | No | `proposals.id` (on delete CASCADE) |
| `version` | `INTEGER` | No |  |
| `created_by` | `VARCHAR(36)` | Yes | `users.id` (on delete SET NULL) |
| `change_note` | `VARCHAR(500)` | No |  |
| `sections` | `JSONB` | No |  |
| `settings` | `JSONB` | No |  |
| `project_id` | `VARCHAR(36)` | No | `projects.id` (on delete CASCADE) |
| `id` | `VARCHAR(36)` | No | Primary key |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | No |  |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | No |  |

Constraints: `uq_proposal_versions_proposal_id`.

Indexes: `ix_proposal_versions_created_by`, `ix_proposal_versions_project_id`, `ix_proposal_versions_proposal_id`.

Regenerate this reference from the repository root with `python scripts/generate_reference_docs.py`, using the project's Python environment.
