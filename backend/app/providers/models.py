import json
from dataclasses import dataclass
from decimal import Decimal

from app.core.config import ModelPrice, get_settings
from app.core.errors import AppError


@dataclass(frozen=True)
class ModelChoice:
    model: str
    price: ModelPrice
    max_output_tokens: int


def load_config() -> dict:
    with get_settings().model_config_path.open(encoding="utf-8") as handle:
        return json.load(handle)


def choose_model(tier: str, agent: str = "") -> ModelChoice:
    s = get_settings()
    cfg = load_config()
    model = cfg["tiers"].get(tier, "")
    override = getattr(s, f"ai_model_{tier}", "")
    if override:
        model = override
    agent_models = {**cfg.get("agents", {}), **json.loads(s.ai_agent_models or "{}")}
    if agent and agent in agent_models and tier != "embedding":
        model = agent_models[agent]
    if not model:
        raise AppError(503, "model_not_configured", f"No AI model is configured for the {tier} tier.")
    prices = {**cfg.get("prices_per_million_tokens", {}), **json.loads(s.ai_model_prices or "{}")}
    if model not in prices:
        raise AppError(
            503,
            "model_price_missing",
            f"No pricing is configured for model {model}. Add it to AI_MODEL_PRICES before running AI.",
        )
    return ModelChoice(
        model=model,
        price=ModelPrice(**prices[model]),
        max_output_tokens=int(cfg.get("max_output_tokens", {}).get(tier, 4000)),
    )


def calculate_cost(price: ModelPrice, input_tokens: int, output_tokens: int, cached_tokens: int = 0) -> Decimal:
    cached_tokens = min(max(cached_tokens, 0), input_tokens)
    cached_rate = price.cached_input if price.cached_input is not None else price.input
    total = (
        Decimal(input_tokens - cached_tokens) * Decimal(str(price.input))
        + Decimal(cached_tokens) * Decimal(str(cached_rate))
        + Decimal(output_tokens) * Decimal(str(price.output))
    )
    return (total / Decimal(1_000_000)).quantize(Decimal("0.00000001"))
