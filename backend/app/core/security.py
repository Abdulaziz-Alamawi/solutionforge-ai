import hashlib
import hmac
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

hasher = PasswordHasher()
_dummy_hash = hasher.hash(secrets.token_urlsafe(24))


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password: str, encoded: str | None) -> bool:
    try:
        valid = hasher.verify(encoded or _dummy_hash, password)
        return bool(valid and encoded)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(48)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))
