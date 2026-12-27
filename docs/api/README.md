# API reference

The backend serves versioned REST endpoints under `/api/v1`. Interactive OpenAPI documentation is available at http://localhost:8000/api/docs, and the machine-readable schema is at http://localhost:8000/api/openapi.json.

## Authentication and requests

Sign in with `POST /api/v1/auth/login`. The backend sets an HttpOnly session cookie. Browser clients should use the same-origin frontend proxy and include credentials.

Every POST, PUT, PATCH, and DELETE request must include `X-SolutionForge-CSRF: 1`. Requests with an `Origin` header must come from an allowed origin.

Project endpoints return only records belonging to the authenticated user and their organization. Administrator endpoints require the administrator role.

Errors have this structure:

```json
{"error": {"code": "unauthenticated", "message": "Please sign in to continue.", "details": null, "request_id": "..."}}
```

Common status codes: 401 for a missing or expired session, 403 for insufficient permissions or usage restrictions, 404 for missing or inaccessible records, 409 for conflicts, 413 for oversized uploads, 422 for validation errors, 429 for rate limits, and 503 when the database is unavailable.

## Health

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | Public |  |
| GET | `/api/v1/health/ready` | Public |  |

## Auth

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/auth/config` | Public |  |
| POST | `/api/v1/auth/setup` | Public | Body: `SetupRequest` |
| POST | `/api/v1/auth/register` | Public | Body: `RegisterRequest` |
| POST | `/api/v1/auth/login` | Public | Body: `LoginRequest` |
| POST | `/api/v1/auth/logout` | Public |  |
| GET | `/api/v1/auth/me` | Signed-in user |  |
| PATCH | `/api/v1/auth/me` | Signed-in user | Body: `ProfileUpdate` |
| POST | `/api/v1/auth/change-password` | Signed-in user | Body: `ChangePasswordRequest` |
| POST | `/api/v1/auth/forgot-password` | Public | Body: `EmailRequest` |
| POST | `/api/v1/auth/reset-password` | Public | Body: `ResetPasswordRequest` |
| POST | `/api/v1/auth/verify-email` | Public | Body: `TokenRequest` |
| POST | `/api/v1/auth/resend-verification` | Public | Body: `EmailRequest` |

## Projects

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/domains` | Signed-in user |  |
| POST | `/api/v1/projects` | Signed-in user | Body: `ProjectCreate` |
| GET | `/api/v1/projects` | Signed-in user | Query: `archived`, `search`, `domain`, `limit`, `offset` |
| GET | `/api/v1/projects/{project_id}` | Signed-in user |  |
| PATCH | `/api/v1/projects/{project_id}` | Signed-in user | Body: `ProjectUpdate` |
| POST | `/api/v1/projects/{project_id}/archive` | Signed-in user |  |
| POST | `/api/v1/projects/{project_id}/restore` | Signed-in user |  |

## Documents

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| POST | `/api/v1/projects/{project_id}/documents` | Signed-in user | Multipart form |
| GET | `/api/v1/projects/{project_id}/documents` | Signed-in user |  |
| GET | `/api/v1/knowledge/documents` | Signed-in user |  |
| POST | `/api/v1/knowledge/documents` | Signed-in user | Multipart form |
| GET | `/api/v1/documents/{document_id}` | Signed-in user |  |
| GET | `/api/v1/documents/{document_id}/status` | Signed-in user |  |
| GET | `/api/v1/documents/{document_id}/download` | Signed-in user |  |
| POST | `/api/v1/documents/{document_id}/reextract` | Signed-in user |  |
| DELETE | `/api/v1/documents/{document_id}` | Signed-in user |  |

## Workflows

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/projects/{project_id}/estimate` | Signed-in user |  |
| POST | `/api/v1/projects/{project_id}/analyze` | Signed-in user | Body: `AnalyzeRequest` |
| GET | `/api/v1/projects/{project_id}/workflows` | Signed-in user |  |
| GET | `/api/v1/workflows/{workflow_id}` | Signed-in user |  |
| GET | `/api/v1/workflows/{workflow_id}/status` | Signed-in user |  |
| POST | `/api/v1/workflows/{workflow_id}/resume` | Signed-in user |  |
| POST | `/api/v1/workflows/{workflow_id}/cancel` | Signed-in user |  |
| GET | `/api/v1/agents` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/agents/activity` | Signed-in user |  |
| GET | `/api/v1/activity/agents` | Signed-in user |  |
| GET | `/api/v1/approvals` | Signed-in user | Query: `project_id` |
| GET | `/api/v1/approvals/{approval_id}` | Signed-in user |  |
| POST | `/api/v1/approvals/{approval_id}` | Signed-in user | Body: `ApprovalDecision` |

## Deliverables

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/projects/{project_id}/requirements` | Signed-in user |  |
| PATCH | `/api/v1/projects/{project_id}/requirements/{requirement_id}` | Signed-in user | Body: `RequirementUpdate` |
| GET | `/api/v1/projects/{project_id}/architecture` | Signed-in user |  |
| PUT | `/api/v1/projects/{project_id}/architecture` | Signed-in user | Body: `ArchitectureOutput` |
| POST | `/api/v1/projects/{project_id}/architecture/regenerate` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/architecture/diagrams/{kind}` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/products` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/bom` | Signed-in user |  |
| PUT | `/api/v1/projects/{project_id}/bom` | Signed-in user | Body: `BOMUpdate` |
| GET | `/api/v1/projects/{project_id}/plan` | Signed-in user |  |
| PUT | `/api/v1/projects/{project_id}/plan` | Signed-in user | Body: `PlanOutput` |
| GET | `/api/v1/projects/{project_id}/proposals` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/proposals/versions/{version}` | Signed-in user |  |
| PUT | `/api/v1/projects/{project_id}/proposals` | Signed-in user | Body: `ProposalUpdate` |

## Knowledge

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| POST | `/api/v1/knowledge/search` | Signed-in user | Body: `SearchRequest` |
| POST | `/api/v1/knowledge/index/{project_id}` | Signed-in user |  |
| GET | `/api/v1/knowledge/status/{project_id}` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/exports/{format}` | Signed-in user |  |

## Dashboard

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/dashboard` | Signed-in user |  |
| GET | `/api/v1/trial/status` | Signed-in user |  |
| GET | `/api/v1/usage/me` | Signed-in user |  |
| GET | `/api/v1/usage/history` | Signed-in user | Query: `limit`, `offset` |
| GET | `/api/v1/notifications` | Signed-in user |  |
| POST | `/api/v1/notifications/read-all` | Signed-in user |  |
| POST | `/api/v1/notifications/{notification_id}/read` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/activity` | Signed-in user |  |
| GET | `/api/v1/projects/{project_id}/evaluations` | Signed-in user |  |

## Admin

| Method | Path | Access | Request |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/dashboard` | Administrator |  |
| GET | `/api/v1/admin/users` | Administrator | Query: `search`, `limit`, `offset` |
| GET | `/api/v1/admin/users/{user_id}` | Administrator |  |
| PATCH | `/api/v1/admin/users/{user_id}` | Administrator | Body: `UserStatusUpdate` |
| GET | `/api/v1/admin/trials` | Administrator |  |
| PATCH | `/api/v1/admin/trials/{user_id}` | Administrator | Body: `TrialUpdate` |
| GET | `/api/v1/admin/usage` | Administrator |  |
| GET | `/api/v1/admin/settings` | Administrator |  |
| PATCH | `/api/v1/admin/settings` | Administrator | Body: `PlatformConfigUpdate` |
| PATCH | `/api/v1/admin/agents/{key}` | Administrator | Body: `AgentToggle` |
| GET | `/api/v1/admin/audit` | Administrator |  |
| GET | `/api/v1/admin/system/health` | Administrator |  |

Regenerate this reference from the repository root with `python scripts/generate_reference_docs.py`, using the project's Python environment.
