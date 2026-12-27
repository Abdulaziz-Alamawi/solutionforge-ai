import openai
from openai.lib._pydantic import to_strict_json_schema
from pydantic import BaseModel

from app.core.config import get_settings
from app.providers.base import AIProvider, Embeddings, Generation, ProviderError
from app.providers.models import ModelChoice, load_config


def translate_error(exc: Exception) -> ProviderError:
    if isinstance(exc, (openai.AuthenticationError, openai.PermissionDeniedError)):
        return ProviderError(
            "invalid_ai_credentials",
            "OpenAI rejected the API credentials. Update OPENAI_API_KEY in the server's local environment file "
            "and restart the backend.",
            status_code=503,
        )
    if isinstance(exc, openai.RateLimitError):
        code = getattr(exc, "code", None)
        if code == "insufficient_quota":
            return ProviderError(
                "ai_quota_exhausted",
                "The OpenAI account has insufficient API quota. The owner must check the OpenAI billing settings.",
                status_code=503,
            )
        return ProviderError("ai_rate_limited", "OpenAI rate limit reached. Try again later.", retryable=True, status_code=429)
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
