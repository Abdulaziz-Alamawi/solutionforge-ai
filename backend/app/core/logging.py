import json
import logging
import re
import sys
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_var: ContextVar[str] = ContextVar("request_id", default="")

_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_\-]{8,}"),
    re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]+"),
    re.compile(r"(?i)(postgres(?:ql)?(?:\+\w+)?://[^:\s]+:)[^@\s]+@"),
    re.compile(r"(?i)((?:password|secret|api_key|token|authorization)[\"']?\s*[:=]\s*[\"']?)[^\s,\"'}]+"),
]


def redact(value: str) -> str:
    value = _PATTERNS[0].sub("[REDACTED]", value)
    for pattern in _PATTERNS[1:]:
        suffix = "@" if pattern is _PATTERNS[2] else ""
        value = pattern.sub(lambda m, suffix=suffix: m.group(1) + "[REDACTED]" + suffix, value)
    try:
        from app.core.config import get_settings

        s = get_settings()
        for secret in (
            s.secret_key,
            s.initial_setup_token,
            s.openai_api_key,
            s.tavily_api_key,
            s.brave_search_api_key,
            s.s3_secret_access_key,
            s.smtp_password,
        ):
            raw = secret.get_secret_value()
            if raw and len(raw) >= 6:
                value = value.replace(raw, "[REDACTED]")
    except Exception:
        pass
    return value


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact(record.getMessage()),
        }
        rid = request_id_var.get()
        if rid:
            payload["request_id"] = rid
        extra = getattr(record, "data", None)
        if isinstance(extra, dict):
            payload["data"] = json.loads(redact(json.dumps(extra, default=str)))
        if record.exc_info:
            payload["exception"] = redact(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    for name in ("httpx", "httpx2", "httpcore", "httpcore2", "openai", "botocore", "boto3"):
        logging.getLogger(name).setLevel(logging.WARNING)
