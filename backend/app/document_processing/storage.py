import os
import re
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import AppError


class Storage(Protocol):
    def put(self, key: str, content: bytes) -> None: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...


def validate_key(key: str) -> None:
    if not re.fullmatch(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*\.[a-z0-9]+", key):
        raise AppError(400, "invalid_storage_key", "Invalid file reference.")


class LocalStorage:
    def __init__(self, root: Path):
        self.root = root.resolve()

    def path(self, key: str) -> Path:
        validate_key(key)
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root):
            raise AppError(400, "invalid_storage_key", "Invalid file reference.")
        return path

    def put(self, key: str, content: bytes) -> None:
        path = self.path(key)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o600)
            with os.fdopen(fd, "wb") as handle:
                handle.write(content)
        except OSError as exc:
            raise AppError(503, "storage_error", "The file could not be saved. Please try again.") from exc

    def get(self, key: str) -> bytes:
        try:
            return self.path(key).read_bytes()
        except FileNotFoundError as exc:
            raise AppError(404, "file_missing", "The stored file could not be found.") from exc
        except OSError as exc:
            raise AppError(503, "storage_error", "The file could not be read.") from exc

    def delete(self, key: str) -> None:
        try:
            self.path(key).unlink(missing_ok=True)
        except OSError as exc:
            raise AppError(503, "storage_error", "The file could not be deleted.") from exc


class S3Storage:
    def __init__(self):
        import boto3

        s = get_settings()
        self.bucket = s.s3_bucket
        kwargs = {"region_name": s.s3_region}
        if s.s3_endpoint_url:
            kwargs["endpoint_url"] = s.s3_endpoint_url
        if s.s3_access_key_id.get_secret_value():
            kwargs["aws_access_key_id"] = s.s3_access_key_id.get_secret_value()
            kwargs["aws_secret_access_key"] = s.s3_secret_access_key.get_secret_value()
        self.client = boto3.client("s3", **kwargs)

    def put(self, key: str, content: bytes) -> None:
        validate_key(key)
        try:
            self.client.put_object(Bucket=self.bucket, Key=key, Body=content, ServerSideEncryption="AES256")
        except Exception as exc:
            raise AppError(503, "storage_error", "The file could not be saved. Please try again.") from exc

    def get(self, key: str) -> bytes:
        validate_key(key)
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except Exception as exc:
            raise AppError(503, "storage_error", "The file could not be read.") from exc

    def delete(self, key: str) -> None:
        validate_key(key)
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except Exception as exc:
            raise AppError(503, "storage_error", "The file could not be deleted.") from exc


def get_storage() -> Storage:
    s = get_settings()
    return S3Storage() if s.storage_backend == "s3" else LocalStorage(s.files_dir)
