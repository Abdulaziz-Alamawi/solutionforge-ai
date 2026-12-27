"""Create a local backup of PostgreSQL and locally stored files."""
import os
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "backend"))

from local_db import data_dir, exe  # noqa: E402


def main():
    from sqlalchemy.engine import make_url

    from app.core.config import get_settings

    settings = get_settings()
    url = make_url(settings.database_url)
    base = data_dir() / "backups"
    base.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dump = base / f"solutionforge-{stamp}.dump"
    env = os.environ.copy()
    if url.password:
        env["PGPASSWORD"] = url.password
    subprocess.run(
        [
            exe("pg_dump"),
            "-h", url.host or "127.0.0.1",
            "-p", str(url.port or 5432),
            "-U", url.username or "solutionforge",
            "-d", url.database or "solutionforge",
            "-Fc",
            "-f", str(dump),
        ],
        env=env,
        check=True,
    )
    archive = base / f"solutionforge-{stamp}.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(dump, "database.dump")
        if settings.storage_backend == "local" and settings.files_dir.exists():
            for path in settings.files_dir.rglob("*"):
                if path.is_file():
                    zf.write(path, "storage/" + path.relative_to(settings.files_dir).as_posix())
    dump.unlink()
    print(f"Backup created: {archive}")
    if settings.storage_backend == "s3":
        print("Object storage files are not included. Enable backups or versioning on the S3 bucket.")


if __name__ == "__main__":
    main()
