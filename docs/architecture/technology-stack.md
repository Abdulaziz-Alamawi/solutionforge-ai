# Technology stack verification

| Technology | Status | Implementation |
| --- | --- | --- |
| Next.js, React, TypeScript | Implemented | `frontend/app/`, `frontend/components/`, and `frontend/features/`; strict TypeScript in `frontend/tsconfig.json` |
| Python, FastAPI, Pydantic | Implemented | FastAPI application in `backend/app/main.py`; Pydantic request, agent, and workflow schemas |
| LangGraph | Implemented | `backend/app/workflows/engine.py` builds the workflow; `backend/app/workflows/checkpoints.py` persists checkpoints |
| OpenAI API and provider abstraction | Implemented; live calls require an API key | `backend/app/providers/base.py` defines the provider interface; `backend/app/providers/openai_provider.py` implements OpenAI generation and embeddings |
| PostgreSQL | Implemented | Local PostgreSQL 16; Docker Compose and Render use PostgreSQL 16 |
| SQLAlchemy, Alembic | Implemented | `backend/app/models/`, `backend/app/database/`, and `backend/migrations/` |
| Embeddings and pgvector | Implemented; live embeddings require an API key | `document_chunks.embedding` stores vectors; `backend/app/retrieval/service.py` generates embeddings and performs vector searches |
| Docker | Prepared and installed locally | `backend/Dockerfile`, `frontend/Dockerfile`, and `docker-compose.yml`; container execution requires a Windows restart |
| Vercel | Prepared; not deployed | `frontend/vercel.json` and the frontend API proxy |
| Render | Prepared; not deployed | `render.yaml` defines the backend and PostgreSQL database |

Deployment requires the owner's approval. See [deployment](../deployment/deployment.md).
