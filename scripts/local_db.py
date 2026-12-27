"""Manage the dedicated local PostgreSQL server for SolutionForge AI."""
import argparse
import os
import secrets
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def data_dir() -> Path:
    override = os.environ.get("SOLUTIONFORGE_DATA_DIR")
    if override:
        return Path(override).expanduser().resolve()
    if os.environ.get("LOCALAPPDATA"):
        return Path(os.environ["LOCALAPPDATA"]) / "SolutionForgeAI"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "solutionforge-ai"


def binary_dirs() -> list[Path]:
    candidates = []
    if os.environ.get("SOLUTIONFORGE_PG_BIN"):
        candidates.append(Path(os.environ["SOLUTIONFORGE_PG_BIN"]))
    try:
        import importlib.util

        spec = importlib.util.find_spec("pixeltable_pgserver")
        if spec and spec.submodule_search_locations:
            candidates.append(Path(list(spec.submodule_search_locations)[0]) / "pginstall" / "bin")
    except (ImportError, ValueError):
        pass
    candidates.append(data_dir() / "postgresql" / "pgsql" / "bin")
    found = shutil.which("pg_ctl")
    if found:
        candidates.append(Path(found).parent)
    return candidates


def exe(name: str) -> str:
    suffix = ".exe" if os.name == "nt" else ""
    for directory in binary_dirs():
        path = directory / f"{name}{suffix}"
        if path.exists():
            return str(path)
    raise SystemExit("PostgreSQL binaries were not found. Install backend/requirements-dev.txt.")


def run(args: list[str], check: bool = True) -> subprocess.CompletedProcess:
    # Avoid capturing pipes: on Windows a started server can inherit them and block the caller.
    result = subprocess.run(
        args,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL if Path(args[0]).stem == "pg_ctl" else subprocess.PIPE,
        stderr=subprocess.DEVNULL if Path(args[0]).stem == "pg_ctl" else subprocess.PIPE,
        text=True,
        check=False,
    )
    if check and result.returncode:
        detail = (result.stderr or "") + (result.stdout or "")
        raise SystemExit(f"Command failed: {Path(args[0]).name} (exit {result.returncode}). {detail}")
    return result


def read_env() -> dict[str, str]:
    path = data_dir() / ".env"
    values: dict[str, str] = {}
    if path.exists():
        from dotenv import dotenv_values

        values = {k: v or "" for k, v in dotenv_values(path).items()}
    return values


def write_private(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(content)


def initialize() -> None:
    base = data_dir()
    base.mkdir(parents=True, exist_ok=True)
    env_path = base / ".env"
    pgdata = base / "data" / "postgres"
    if not env_path.exists():
        if pgdata.exists():
            raise SystemExit(f"Database data exists, but {env_path} is missing. Restore the configuration file.")
        password = secrets.token_urlsafe(32)
        template = (ROOT / ".env.example").read_text(encoding="utf-8")
        template = template.replace("SECRET_KEY=", f"SECRET_KEY={secrets.token_urlsafe(48)}", 1)
        url = f"postgresql+psycopg://solutionforge:{password}@127.0.0.1:55432/solutionforge"
        template = template.replace("DATABASE_URL=", f"DATABASE_URL={url}", 1)
        write_private(env_path, template)
        print(f"Created local configuration: {env_path}")
    else:
        print(f"Using existing local configuration: {env_path}")

    from sqlalchemy.engine import make_url

    url = make_url(read_env()["DATABASE_URL"])
    if url.host not in ("127.0.0.1", "localhost") or url.port != 55432:
        print("Configuration uses an external database; local PostgreSQL was not initialized.")
        return
    if not (pgdata / "PG_VERSION").exists():
        pgdata.parent.mkdir(parents=True, exist_ok=True)
        pwfile = base / "data" / "init-password"
        try:
            write_private(pwfile, (url.password or "") + "\n")
            run([
                exe("initdb"), "-D", str(pgdata), "-U", url.username or "solutionforge",
                "--pwfile", str(pwfile), "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C",
            ])
        finally:
            pwfile.unlink(missing_ok=True)
        with (pgdata / "postgresql.conf").open("a", encoding="utf-8") as handle:
            handle.write(
                "\nlisten_addresses = '127.0.0.1'\nport = 55432\n"
                "shared_buffers = '64MB'\nmax_connections = 80\n"
            )
        print("Initialized dedicated PostgreSQL database.")


def status() -> bool:
    pgdata = data_dir() / "data" / "postgres"
    if not (pgdata / "PG_VERSION").exists():
        return False
    return run([exe("pg_ctl"), "-D", str(pgdata), "status"], check=False).returncode == 0


def start() -> None:
    initialize()
    from sqlalchemy.engine import make_url

    url = make_url(read_env()["DATABASE_URL"])
    if url.host not in ("127.0.0.1", "localhost") or url.port != 55432:
        return
    base = data_dir()
    pgdata = base / "data" / "postgres"
    logs = base / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    if not status():
        log = (logs / "postgres.log").open("ab")
        try:
            flags = 0
            if os.name == "nt":
                flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
            result = subprocess.run(
                [exe("pg_ctl"), "-D", str(pgdata), "-w", "-t", "60", "start"],
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=log,
                creationflags=flags,
                check=False,
            )
        finally:
            log.close()
        if result.returncode:
            raise SystemExit(f"PostgreSQL could not start. See {logs / 'postgres.log'}.")
    import psycopg

    with psycopg.connect(
        host=url.host, port=url.port, user=url.username, password=url.password,
        dbname="postgres", autocommit=True,
    ) as conn:
        for name in ("solutionforge", "solutionforge_test"):
            exists = conn.execute("SELECT 1 FROM pg_database WHERE datname=%s", (name,)).fetchone()
            if not exists:
                conn.execute(psycopg.sql.SQL("CREATE DATABASE {}").format(psycopg.sql.Identifier(name)))
    print("PostgreSQL is running on 127.0.0.1:55432.")


def stop() -> None:
    if status():
        run([exe("pg_ctl"), "-D", str(data_dir() / "data" / "postgres"), "-w", "-m", "fast", "stop"])
        print("PostgreSQL stopped.")
    else:
        print("PostgreSQL is not running.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init", "start", "stop", "status"])
    action = parser.parse_args().action
    if action == "init":
        initialize()
    elif action == "start":
        start()
    elif action == "stop":
        stop()
    else:
        print("running" if status() else "stopped")


if __name__ == "__main__":
    main()
