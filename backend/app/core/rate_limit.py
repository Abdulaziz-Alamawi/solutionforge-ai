from datetime import timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import token_hash
from app.database.base import aware, utcnow
from app.database.session import lock, session_scope
from app.models import RateLimitBucket


def check_rate(scope: str, identity: str, limit: int, window_seconds: int = 60) -> None:
    if not get_settings().rate_limit_enabled:
        return
    key = f"{scope}:{token_hash(identity)}"
    exceeded = False
    with session_scope() as db:
        lock(db, "rate:" + key)
        now = utcnow()
        bucket = db.scalar(select(RateLimitBucket).where(RateLimitBucket.key == key))
        if bucket is None:
            db.add(RateLimitBucket(key=key, window_start=now, count=1))
        elif now - aware(bucket.window_start) >= timedelta(seconds=window_seconds):
            bucket.window_start = now
            bucket.count = 1
        elif bucket.count >= limit:
            exceeded = True
        else:
            bucket.count += 1
    if exceeded:
        raise AppError(429, "rate_limited", "Too many requests. Please wait and try again.")
