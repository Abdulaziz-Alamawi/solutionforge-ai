from app.providers.base import AIProvider, MeteredAI

_override: AIProvider | None = None


def get_provider() -> AIProvider:
    if _override is not None:
        return _override
    from app.providers.openai_provider import OpenAIProvider

    return OpenAIProvider()


def get_ai() -> MeteredAI:
    return MeteredAI(get_provider())


def set_provider(provider: AIProvider | None) -> None:
    """Override the provider for isolated automated tests."""
    global _override
    _override = provider
