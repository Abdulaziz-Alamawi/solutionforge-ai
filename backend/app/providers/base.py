import json
import logging
import random
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.logging import redact
from app.providers.models import ModelChoice, choose_model
from app.usage_management import budget
from app.usage_management.budget import UsageContext

T = TypeVar("T", bound=BaseModel)
logger = logging.getLogger(__name__)


class ProviderError(AppError):
    def __init__(
        self,
        code: str,
        message: str,
        *,
        retryable: bool = False,
        uncertain_charge: bool = False,
        status_code: int = 502,
    ):
        super().__init__(status_code, code, message)
        self.retryable = retryable
        self.uncertain_charge = uncertain_charge


@dataclass
class Generation:
    text: str
    input_tokens: int
    output_tokens: int
    cached_tokens: int = 0


@dataclass
class Embeddings:
    vectors: list[list[float]]
    input_tokens: int


class AIProvider(ABC):
    name: str

    @abstractmethod
    def available(self) -> bool: ...

    @abstractmethod
    def require_available(self) -> None: ...

    @abstractmethod
    def generate(self, choice: ModelChoice, system: str, prompt: str, schema: type[BaseModel]) -> Generation: ...

    @abstractmethod
    def embed(self, choice: ModelChoice, texts: list[str]) -> Embeddings: ...


class MeteredAI:
    """Enforce budgets and record every provider attempt."""

    def __init__(self, provider: AIProvider):
        self.provider = provider

    def structured(
        self,
        ctx: UsageContext,
        *,
        tier: str,
        system: str,
        prompt: str,
        schema: type[T],
    ) -> T:
        self.provider.require_available()
        choice = choose_model(tier, ctx.agent)
        s = get_settings()
        current_prompt = prompt
        last_error: ProviderError | None = None
        for attempt in range(s.ai_max_retries + 1):
            schema_text = json.dumps(schema.model_json_schema(), ensure_ascii=False)
            estimated = budget.estimate_tokens(system + current_prompt + schema_text) + 100
            reservation = budget.reserve(ctx, choice, estimated)
            started = time.perf_counter()
            generation: Generation | None = None
            try:
                generation = self.provider.generate(choice, system, current_prompt, schema)
                duration = int((time.perf_counter() - started) * 1000)
                try:
                    result = schema.model_validate_json(generation.text)
                except (ValidationError, ValueError) as exc:
                    raise ProviderError(
                        "invalid_ai_response",
                        "The AI provider returned a response that does not match the required structure.",
                        retryable=True,
                    ) from exc
            except ProviderError as exc:
                duration = int((time.perf_counter() - started) * 1000)
                budget.settle(
                    reservation,
                    choice,
                    input_tokens=generation.input_tokens if generation else 0,
                    output_tokens=generation.output_tokens if generation else 0,
                    cached_tokens=generation.cached_tokens if generation else 0,
                    duration_ms=duration,
                    status="failed",
                    error=redact(exc.message),
                    retain_reservation=exc.uncertain_charge and generation is None,
                )
                last_error = exc
                if not exc.retryable or attempt >= s.ai_max_retries:
                    raise
                if exc.code == "invalid_ai_response":
                    current_prompt = (
                        prompt
                        + "\n\nThe previous response was invalid. Return only a complete JSON object matching the required schema."
                    )
                time.sleep(min(8.0, (2**attempt) * 0.5) + random.uniform(0, 0.25))
                continue
            except Exception as exc:
                budget.settle(
                    reservation,
                    choice,
                    input_tokens=0,
                    duration_ms=int((time.perf_counter() - started) * 1000),
                    status="failed",
                    error=f"Unexpected provider error: {type(exc).__name__}",
                    retain_reservation=True,
                )
                raise ProviderError("ai_error", "The AI request failed unexpectedly.") from exc
            budget.settle(
                reservation,
                choice,
                input_tokens=generation.input_tokens,
                output_tokens=generation.output_tokens,
                cached_tokens=generation.cached_tokens,
                duration_ms=duration,
            )
            logger.info(
                "ai_call",
                extra={"data": {"agent": ctx.agent, "model": choice.model, "duration_ms": duration}},
            )
            return result
        assert last_error is not None
        raise last_error

    def embeddings(self, ctx: UsageContext, texts: list[str]) -> tuple[list[list[float]], str]:
        self.provider.require_available()
        choice = choose_model("embedding")
        s = get_settings()
        all_vectors: list[list[float]] = []
        for start in range(0, len(texts), 64):
            batch = texts[start : start + 64]
            for attempt in range(s.ai_max_retries + 1):
                estimated = sum(budget.estimate_tokens(t) for t in batch)
                reservation = budget.reserve(ctx, choice, estimated, operation="embedding")
                started = time.perf_counter()
                try:
                    result = self.provider.embed(choice, batch)
                    if len(result.vectors) != len(batch):
                        raise ProviderError("invalid_embedding", "The AI provider returned an invalid number of embeddings.")
                except ProviderError as exc:
                    budget.settle(
                        reservation,
                        choice,
                        input_tokens=0,
                        duration_ms=int((time.perf_counter() - started) * 1000),
                        status="failed",
                        error=redact(exc.message),
                        retain_reservation=exc.uncertain_charge,
                    )
                    if not exc.retryable or attempt >= s.ai_max_retries:
                        raise
                    time.sleep(min(8.0, (2**attempt) * 0.5))
                    continue
                except Exception as exc:
                    budget.settle(
                        reservation,
                        choice,
                        input_tokens=0,
                        status="failed",
                        error=f"Unexpected provider error: {type(exc).__name__}",
                        retain_reservation=True,
                    )
                    raise ProviderError("ai_error", "The embedding request failed unexpectedly.") from exc
                budget.settle(
                    reservation,
                    choice,
                    input_tokens=result.input_tokens,
                    duration_ms=int((time.perf_counter() - started) * 1000),
                )
                all_vectors.extend(result.vectors)
                break
        return all_vectors, choice.model
