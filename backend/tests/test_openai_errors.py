import logging

import httpx2
import openai
import pytest
from pydantic import BaseModel

from app.providers.base import ProviderError
from app.providers.models import ModelChoice
from app.providers.openai_provider import OpenAIProvider


class Result(BaseModel):
    value: str


@pytest.mark.parametrize(
    ("code", "kind", "message", "expected", "retryable"),
    [
        ("insufficient_quota", "insufficient_quota", "You exceeded your current quota.", "ai_quota_exhausted", False),
        ("credit_balance_exhausted", "insufficient_quota", "No credits remaining.", "ai_quota_exhausted", False),
        ("billing_not_active", "billing_not_active", "Billing inactive.", "ai_quota_exhausted", False),
        (None, "insufficient_quota", "Quota exceeded.", "ai_quota_exhausted", False),
        (None, None, "You exceeded your current quota, please check your plan.", "ai_quota_exhausted", False),
        ("organization_spend_limit_exceeded", "insufficient_quota", "Limit reached.", "ai_spend_limit_exceeded", False),
        ("project_spend_limit_exceeded", "insufficient_quota", "Limit reached.", "ai_spend_limit_exceeded", False),
        ("api_key_spend_limit_exceeded", "insufficient_quota", "Limit reached.", "ai_spend_limit_exceeded", False),
        ("organization_usage_limit_exceeded", "insufficient_quota", "Limit reached.", "ai_spend_limit_exceeded", False),
        ("rate_limit_exceeded", "tokens", "Rate limit reached for tokens.", "ai_rate_limited", True),
        ("slow_down", "rate_limit_error", "Slow down.", "ai_rate_limited", True),
        (None, None, "Too many requests.", "ai_rate_limit_unknown", True),
    ],
)
@pytest.mark.parametrize("operation", ["embedding", "generation"])
def test_openai_429_classification(monkeypatch, caplog, code, kind, message, expected, retryable, operation):
    def respond(request):
        return httpx2.Response(
            429,
            json={"error": {"code": code, "type": kind, "message": message + " private-provider-detail"}},
            headers={"x-request-id": "req_test"},
        )

    provider = OpenAIProvider()
    monkeypatch.setattr(
        provider,
        "_client",
        lambda: openai.OpenAI(
            api_key="test-key",
            max_retries=0,
            http_client=httpx2.Client(transport=httpx2.MockTransport(respond)),
        ),
    )
    with caplog.at_level(logging.WARNING), pytest.raises(ProviderError) as caught:
        if operation == "embedding":
            provider.embed(ModelChoice(model="text-embedding-3-small", price=None, max_output_tokens=0), ["test"])
        else:
            provider.generate(ModelChoice(model="test-model", price=None, max_output_tokens=10), "system", "prompt", Result)

    assert caught.value.code == expected
    assert caught.value.retryable is retryable
    records = [record for record in caplog.records if record.message == "openai_rate_limit"]
    assert len(records) == 1
    assert records[0].data["provider_code"] == code
    assert records[0].data["provider_request_id"] == "req_test"
    assert "private-provider-detail" not in str(records[0].data)

