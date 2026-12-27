import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import admin, auth, dashboard, deliverables, documents, health, knowledge, projects, workflows
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.logging import configure_logging, request_id_var
from app.core.security import new_token
from app.database.session import dispose_engine, session_scope
from app.models import User
from app.services.activity import record_error
from app.workflows.manager import manager

logger = logging.getLogger("solutionforge")


def ensure_setup_token() -> None:
    path = get_settings().data_dir / "setup-token"
    configured = get_settings().initial_setup_token.get_secret_value()
    with session_scope() as db:
        exists = db.scalar(select(User.id).where(User.role == "admin").limit(1))
    if exists:
        path.unlink(missing_ok=True)
        return
    if configured:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(new_token())


def error_response(status: int, code: str, message: str, details=None) -> JSONResponse:
    headers = {"Retry-After": "60"} if status == 429 else None
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "details": details, "request_id": request_id_var.get()}},
        headers=headers,
    )


def create_app() -> FastAPI:
    s = get_settings()
    configure_logging(s.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ensure_setup_token()
        if s.workers_enabled:
            manager.start()
        try:
            yield
        finally:
            manager.stop()
            dispose_engine()

    app = FastAPI(
        title="SolutionForge AI API",
        version="0.1.0",
        description="Autonomous technology solutions and RFP engineering platform.",
        lifespan=lifespan,
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        redoc_url=None,
    )

    @app.middleware("http")
    async def security_middleware(request: Request, call_next):
        rid = uuid.uuid4().hex
        token = request_id_var.set(rid)
        started = time.perf_counter()
        try:
            if request.method not in ("GET", "HEAD", "OPTIONS"):
                origin = request.headers.get("origin")
                if origin and origin.rstrip("/") not in s.allowed_origins:
                    return error_response(403, "invalid_origin", "Request origin is not allowed.")
                if request.headers.get("x-solutionforge-csrf") != "1":
                    return error_response(403, "csrf_failed", "Missing request verification header.")
            length = request.headers.get("content-length")
            max_bytes = (s.max_upload_mb + 2) * 1024 * 1024
            if length:
                try:
                    if int(length) > max_bytes:
                        return error_response(413, "request_too_large", "The request exceeds the allowed size.")
                except ValueError:
                    return error_response(400, "invalid_length", "Invalid content length.")
            response = await call_next(request)
            response.headers["X-Request-ID"] = rid
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["X-Frame-Options"] = "DENY"
            response.headers["Referrer-Policy"] = "no-referrer"
            if request.url.path.startswith("/api/v1"):
                response.headers["Cache-Control"] = "no-store"
            logger.info(
                "request",
                extra={
                    "data": {
                        "method": request.method,
                        "path": request.url.path,
                        "status": response.status_code,
                        "duration_ms": round((time.perf_counter() - started) * 1000),
                    }
                },
            )
            return response
        finally:
            request_id_var.reset(token)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-SolutionForge-CSRF", "Idempotency-Key"],
    )

    @app.exception_handler(AppError)
    async def app_error(request: Request, exc: AppError):
        return error_response(exc.status_code, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        details = [
            {"field": ".".join(str(p) for p in err.get("loc", []) if p != "body"), "message": err.get("msg", "")}
            for err in exc.errors()
        ]
        return error_response(422, "validation_error", "Please correct the invalid fields.", details)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException):
        return error_response(exc.status_code, "http_error", str(exc.detail))

    @app.exception_handler(IntegrityError)
    async def integrity_error(request: Request, exc: IntegrityError):
        record_error("database", "Database integrity conflict.", {"path": request.url.path})
        return error_response(409, "conflict", "The operation conflicts with existing data.")

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, exc: SQLAlchemyError):
        record_error("database", f"Database error: {type(exc).__name__}", {"path": request.url.path})
        return error_response(503, "database_error", "The database is temporarily unavailable. Please try again.")

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception):
        record_error("api", f"Unexpected error: {type(exc).__name__}", {"path": request.url.path})
        return error_response(500, "internal_error", "An unexpected error occurred. Please try again.")

    api = APIRouter(prefix="/api/v1")
    for module in (health, auth, projects, documents, workflows, deliverables, knowledge, dashboard, admin):
        api.include_router(module.router)
    app.include_router(api)
    app.include_router(health.router, include_in_schema=False)
    return app
