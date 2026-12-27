from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import inspect

HIDDEN = {"password_hash", "token_hash", "storage_key", "embedding"}


def jsonable(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, dict):
        return {str(k): jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [jsonable(v) for v in value]
    return value


def serialize(obj: Any, exclude: set[str] | None = None) -> dict:
    hidden = HIDDEN | (exclude or set())
    return {
        attr.key: jsonable(getattr(obj, attr.key))
        for attr in inspect(obj).mapper.column_attrs
        if attr.key not in hidden
    }
