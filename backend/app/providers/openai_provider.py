import logging
import re

import openai
from openai.lib._pydantic import to_strict_json_schema
from pydantic import BaseModel

from app.core.config import get_settings
from app.providers.base import AIProvider, Embeddings, Generation, ProviderError
from app.providers.models import ModelChoice, load_config


logger = logging.getLogger(__name__)

_QUOTA_ERRORS = {
    "credit_balance_exhausted": (
        "ai_quota_exhausted",
        "The OpenAI account has no API credits remaining. The owner must check the OpenAI billing settings before resuming.",
    ),
    "billing_not_active": (
        "ai_quota_exhausted",
        "OpenAI API billing is not active. The owner must check the OpenAI billing settings before resuming.",
    ),
    "insufficient_quota": (
        "ai_quota_exhausted",
        "The OpenAI account has insufficient API quota. The owner must check the OpenAI billing settings.",
    ),
    "organization_spend_limit_exceeded": (
        "ai_spend_limit_exceeded",
        "The OpenAI organization has reached its spending limit. The owner must check the organization's OpenAI spending limit.",
    ),
    "project_spend_limit_exceeded": (
        "ai_spend_limit_exceeded",
        "The OpenAI project has reached its spending limit. The owner must check the project's OpenAI spending limit.",
    ),
    "api_key_spend_limit_exceeded": (
        "ai_spend_limit_exceeded",
        "The OpenAI API key has reached its spending limit. The owner must check the API key's OpenAI spending limit.",
    ),
    "organization_usage_limit_exceeded": (
        "ai_spend_limit_exceeded",
        "The OpenAI organization has reached its usage limit. The owner must check the organization's OpenAI usage limits.",
    ),
}


def _safe_identifier(value: object) -> str | None:
    if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,120}", value) and not value.startswith("sk-"):
        return value
    return None


def _rate_limit_error(exc: openai.RateLimitError) -> ProviderError:
    body = exc.body if isinstance(exc.body, dict) else {}
    nested = body.get("error")
    if isinstance(nested, dict):
        body = nested
    code = body.get("code") or exc.code
    kind = body.get("type") or exc.type
    message = body.get("message")
    message = (message if isinstance(message, str) else exc.message).lower()

    result: ProviderError | None = None
    for value in (code, kind):
        if isinstance(value, str) and value in _QUOTA_ERRORS:
            app_code, app_message = _QUOTA_ERRORS[value]
            result = ProviderError(app_code, app_message, retryable=False, status_code=503)
            break
    if result is None and (
        "exceeded your current quota" in message
        or "insufficient_quota" in message
        or "credit balance" in message and ("exhausted" in message or "depleted" in message)
    ):
        app_code, app_message = _QUOTA_ERRORS["insufficient_quota"]
        result = ProviderError(app_code, app_message, retryable=False, status_code=503)
    if result is None:
        if code in ("rate_limit_exceeded", "slow_down") or kind in ("rate_limit_error", "tokens", "requests"):
            result = ProviderError(
                "ai_rate_limited",
                "OpenAI temporarily limited requests or tokens. Wait a moment and resume the workflow.",
                retryable=True,
                status_code=429,
            )
        else:
            result = ProviderError(
                "ai_rate_limit_unknown",
                "OpenAI rejected the request (HTTP 429) without identifying the cause. Wait a moment before resuming. "
                "If the error continues, the owner should check the OpenAI API credits, billing, and spending limits.",
                retryable=True,
                status_code=429,
            )
    logger.warning(
        "openai_rate_limit",
        extra={
            "data": {
                "status": exc.status_code,
                "provider_code": _safe_identifier(code),
                "provider_type": _safe_identifier(kind),
                "provider_request_id": _safe_identifier(exc.request_id),
                "error_code": result.code,
            }
        },
    )
    return result


def translate_error(exc: Exception) -> ProviderError:
    if isinstance(exc, (openai.AuthenticationError, openai.PermissionDeniedError)):
        return ProviderError(
            "invalid_ai_credentials",
            "OpenAI rejected the API credentials. Update OPENAI_API_KEY in the server's local environment file "
            "and restart the backend.",
            status_code=503,
        )
    if isinstance(exc, openai.RateLimitError):
        return _rate_limit_error(exc)
    if isinstance(exc, openai.APITimeoutError):
        return ProviderError("ai_timeout", "The OpenAI request timed out.", retryable=True, uncertain_charge=True, status_code=504)
    if isinstance(exc, openai.APIConnectionError):
        return ProviderError("ai_connection", "Could not connect to OpenAI.", retryable=True, uncertain_charge=True)
    if isinstance(exc, openai.NotFoundError):
        return ProviderError(
            "ai_model_unavailable",
            "The configured OpenAI model is unavailable to this account. Check the central model configuration.",
            status_code=503,
        )
    if isinstance(exc, openai.BadRequestError):
        return ProviderError("ai_bad_request", "OpenAI rejected the request parameters or input size.")
    if isinstance(exc, openai.InternalServerError):
        return ProviderError("ai_unavailable", "OpenAI is temporarily unavailable.", retryable=True, uncertain_charge=True)
    if isinstance(exc, openai.APIStatusError):
        return ProviderError("ai_error", f"OpenAI returned an error (HTTP {exc.status_code}).")
    return ProviderError("ai_error", f"OpenAI request failed ({type(exc).__name__}).", uncertain_charge=True)


class OpenAIProvider(AIProvider):
    name = "openai"

    def available(self) -> bool:
        return bool(get_settings().openai_api_key.get_secret_value())

    def require_available(self) -> None:
        if not self.available():
            s = get_settings()
            raise ProviderError(
                "missing_ai_credentials",
                f"OpenAI is not configured. Set OPENAI_API_KEY in {s.data_dir / '.env'} "
                "or in the backend server environment, then restart the backend.",
                status_code=503,
            )

    def _client(self) -> openai.OpenAI:
        self.require_available()
        s = get_settings()
        return openai.OpenAI(
            api_key=s.openai_api_key.get_secret_value(),
            timeout=s.ai_timeout_seconds,
            max_retries=0,
        )

    def generate(self, choice: ModelChoice, system: str, prompt: str, schema: type[BaseModel]) -> Generation:
        try:
            with self._client() as client:
                response = client.responses.create(
                    model=choice.model,
                    instructions=system,
                    input=prompt,
                    max_output_tokens=choice.max_output_tokens,
                    store=False,
                    text={
                        "format": {
                            "type": "json_schema",
                            "name": schema.__name__[:64],
                            "schema": to_strict_json_schema(schema),
                            "strict": True,
                        }
                    },
                )
        except ProviderError:
            raise
        except Exception as exc:
            raise translate_error(exc) from exc
        usage = response.usage
        if usage is None:
            raise ProviderError(
                "ai_usage_missing",
                "OpenAI did not return usage information. The reserved budget was retained.",
                uncertain_charge=True,
            )
        details = getattr(usage, "input_tokens_details", None)
        cached = int(getattr(details, "cached_tokens", 0) or 0)
        text = response.output_text or ""
        if response.status == "incomplete":
            # Return invalid content so the metered layer records actual usage and retries.
            text = ""
        return Generation(
            text=text,
            input_tokens=int(usage.input_tokens),
            output_tokens=int(usage.output_tokens),
            cached_tokens=cached,
        )

    def embed(self, choice: ModelChoice, texts: list[str]) -> Embeddings:
        dimensions = int(load_config()["embedding_dimensions"])
        try:
            with self._client() as client:
                response = client.embeddings.create(
                    model=choice.model,
                    input=texts,
                    dimensions=dimensions,
                    encoding_format="float",
                )
        except ProviderError as exc:
            raise exc
        except Exception as exc:
            raise translate_error(exc) from exc
        vectors = [item.embedding for item in sorted(response.data, key=lambda item: item.index)]
        if any(len(v) != dimensions for v in vectors):
            raise ProviderError("invalid_embedding", "OpenAI returned embeddings with unexpected dimensions.")
        return Embeddings(vectors=vectors, input_tokens=int(response.usage.total_tokens))
