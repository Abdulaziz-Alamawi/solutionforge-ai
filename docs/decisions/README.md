# Technical decisions

## 1. Private organizations

Each new user receives a separate organization. Projects store both owner and organization identifiers. The initial interface does not support sharing projects between members. This keeps customer documents private while preserving a database structure that can support shared organizations later.

## 2. Database-backed background work

A bounded worker pool inside the backend executes workflows. PostgreSQL stores workflow state and LangGraph checkpoints. This avoids requiring Redis for the initial deployment. Run one backend instance; multiple instances would require a distributed worker design.

## 3. Same-origin API proxy

The browser sends API requests to the Next.js frontend, which forwards them to FastAPI. Session cookies remain HttpOnly and first-party. Mutating requests require a custom CSRF header and an allowed origin.

The backend sees the frontend proxy's address for proxied requests. IP-based authentication limits can therefore be shared by users behind the same proxy. Review these limits before a public beta.

## 4. Local data outside OneDrive

On Windows, dependencies, secrets, database files, uploads, logs, and backups are stored in `%LOCALAPPDATA%\SolutionForgeAI`. Frontend dependency and build directories are linked into the repository with directory junctions.

## 5. Portable PostgreSQL with pgvector

Local development uses the PostgreSQL 16 binaries bundled with `pixeltable-pgserver`, which include a compatible pgvector extension. The separately downloaded EDB PostgreSQL 16 binaries could not load the copied pgvector library. The local server listens only on `127.0.0.1:55432`.

## 6. Deterministic financial calculations and final validation

The cost service calculates extended prices and totals using decimal arithmetic. Missing prices remain unavailable until the user or a source supplies them. Final validation uses deterministic checks after the independent AI quality review.

## 7. Human approval gates

The workflow pauses for ambiguous critical requirements, significant architecture trade-offs, commercial assumptions, and final proposal approval. Approval records a decision and never sends a proposal or contacts a vendor.
