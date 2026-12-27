# SolutionForge AI architecture

SolutionForge AI is a multi-tenant SaaS application that turns customer requirements into reviewed technology solutions and technical proposals.

## Layers

| Layer | Responsibility |
| --- | --- |
| Presentation | Next.js, React, TypeScript, Tailwind CSS, and shadcn/ui components. Browser requests go through a same-origin frontend proxy. |
| API | Versioned FastAPI REST endpoints under `/api/v1`, with OpenAPI documentation. |
| Authentication and authorization | Argon2 password hashing, server-side sessions in HttpOnly cookies, CSRF protection, administrator and standard-user roles. |
| Application services | Projects, documents, deliverables, approvals, notifications, and administration. |
| Subscription and usage | Database-backed trials, quotas, atomic budget reservations, and usage records. Plans are modeled so paid plans can be added later. |
| Orchestration | LangGraph workflow with conditional routing, parallel specialists, persistent checkpoints, bounded retries, and human approval. |
| Specialist agents | Extensible registry of typed agents, each with its own instructions, input, and output schemas. |
| AI provider | Provider interface with an OpenAI implementation and centralized model configuration. |
| Document processing | Validated uploads, private file storage, extraction from PDF, DOCX, XLSX, CSV, and TXT, optional OCR. |
| Knowledge retrieval | Chunking, embeddings, pgvector search, metadata filters, and source attribution. |
| Research | Approved search-provider interface and safe source inspection. |
| Persistence | PostgreSQL through SQLAlchemy and Alembic. Files are stored outside the database. |
| Observability | Structured JSON logs, agent execution traces, token and cost records, and system errors. |

## Tenancy and security

Every user receives a private organization at registration. Projects belong to an owner and an organization. Child records reference their project, and every request checks the authenticated user's ownership and organization. Administrators manage accounts and view aggregate usage; they do not automatically receive access to private project content.

Uploaded documents and retrieved text are untrusted. They are passed to models as delimited data. Agents have no shell, unrestricted filesystem access, or ability to perform external business actions.

## Workflow

1. Initialize the project and verify permissions, trial status, quota, and credentials.
2. Plan the work and select relevant specialists.
3. Analyze the RFP and business requirements.
4. Run selected specialists and product research in parallel.
5. Consolidate the architecture.
6. Prepare the bill of materials, costs, and implementation plan.
7. Generate the proposal.
8. Run independent quality review and bounded revisions.
9. Validate the deliverables and request human approval.

Successful agent results are persisted and reused when a workflow resumes. Background execution uses a bounded in-process worker pool backed by database records, so Redis is unnecessary for the initial single-instance deployment.

## Deployment

The frontend is prepared for Vercel, the backend for Render, and the database for managed PostgreSQL. Production files should use S3-compatible object storage. Docker Compose runs the complete stack locally. See `docs/deployment/`.
