from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.database.session import get_engine

router = APIRouter(tags=["Health"])


@router.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "solutionforge-api", "version": "0.1.0"}


@router.get("/health/ready")
def ready():
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
            revision = connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            vector = False
            if connection.dialect.name == "postgresql":
                vector = bool(
                    connection.execute(text("SELECT 1 FROM pg_extension WHERE extname='vector'")).scalar()
                )
        return {
            "status": "ok",
            "database": "connected",
            "migration": revision,
            "pgvector": vector,
            "ai_configured": bool(get_settings().openai_api_key.get_secret_value()),
        }
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"status": "unavailable", "database": "unavailable"},
        )
