"""Start, stop, or check the local SolutionForge AI application."""
import argparse
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import psutil
from local_db import data_dir
from local_db import start as start_db
from local_db import stop as stop_db

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


def python_path() -> str:
    candidate = data_dir() / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    return str(candidate) if candidate.exists() else sys.executable


def pid_file(name: str) -> Path:
    return data_dir() / f"{name}.pid"


def running(name: str):
    path = pid_file(name)
    if not path.exists():
        return None
    try:
        process = psutil.Process(int(path.read_text().strip()))
        # Check the recorded creation time to avoid acting on a reused PID.
        marker = data_dir() / f"{name}.created"
        if marker.exists() and abs(process.create_time() - float(marker.read_text())) > 1:
            return None
        return process if process.is_running() else None
    except (ValueError, psutil.Error):
        return None


def launch(name: str, args: list[str], cwd: Path) -> None:
    if running(name):
        print(f"{name} is already running.")
        return
    logs = data_dir() / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    flags = 0
    if os.name == "nt":
        flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
    with (logs / f"{name}.log").open("ab") as log:
        process = subprocess.Popen(
            args,
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=log,
            creationflags=flags,
            start_new_session=os.name != "nt",
        )
    pid_file(name).write_text(str(process.pid))
    (data_dir() / f"{name}.created").write_text(str(psutil.Process(process.pid).create_time()))


def migrate() -> None:
    subprocess.run([python_path(), "-m", "alembic", "upgrade", "head"], cwd=BACKEND, check=True)


def wait(url: str, name: str, timeout: int = 90) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=3) as response:
                if response.status == 200:
                    print(f"{name}: {url}")
                    return
        except Exception:
            pass
        if not running(name):
            raise SystemExit(f"{name} stopped. See {data_dir() / 'logs' / (name + '.log')}.")
        time.sleep(1)
    raise SystemExit(f"{name} did not become ready. See {data_dir() / 'logs' / (name + '.log')}.")


def ipv6_available() -> bool:
    if not socket.has_ipv6:
        return False
    try:
        with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as sock:
            sock.bind(("::1", 0))
        return True
    except OSError:
        return False


def start(production: bool = False) -> None:
    start_db()
    migrate()
    launch(
        "backend",
        [python_path(), "-m", "uvicorn", "app.main:create_app", "--factory", "--host", "127.0.0.1", "--port", "8000"],
        BACKEND,
    )
    node = shutil.which("node")
    next_cli = FRONTEND / "node_modules" / "next" / "dist" / "bin" / "next"
    if not node or not next_cli.exists():
        raise SystemExit("Frontend dependencies are missing. Run scripts/setup_local.py.")
    mode = "start" if production else "dev"
    args = [node, str(next_cli), mode, "--hostname", "127.0.0.1", "--port", "3000"]
    modules = FRONTEND / "node_modules"
    linked = modules.is_symlink() or (hasattr(modules, "is_junction") and modules.is_junction())
    if not production and linked:
        # Turbopack cannot resolve dependencies through a Windows directory junction.
        args.append("--webpack")
    launch("frontend", args, FRONTEND)
    wait("http://127.0.0.1:8000/api/v1/health/ready", "backend")
    wait("http://127.0.0.1:3000/login", "frontend")
    if ipv6_available():
        launch("localhost-ipv6", [python_path(), str(ROOT / "scripts" / "localhost_ipv6.py")], ROOT)
        wait("http://[::1]:3000/login", "localhost-ipv6", timeout=15)
    wait("http://localhost:3000/login", "frontend")
    print("Open http://localhost:3000")


def stop_process(name: str) -> None:
    process = running(name)
    if process:
        children = process.children(recursive=True)
        for child in children:
            try:
                child.terminate()
            except psutil.Error:
                pass
        process.terminate()
        psutil.wait_procs([process, *children], timeout=10)
        print(f"Stopped {name}.")
    pid_file(name).unlink(missing_ok=True)
    (data_dir() / f"{name}.created").unlink(missing_ok=True)


def stop(database: bool = False) -> None:
    stop_process("localhost-ipv6")
    stop_process("frontend")
    stop_process("backend")
    if database:
        stop_db()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["start", "stop", "status", "migrate"])
    parser.add_argument("--production", action="store_true", help="Serve an existing frontend production build.")
    parser.add_argument("--database", action="store_true", help="Also stop the local database.")
    args = parser.parse_args()
    if args.action == "start":
        start(args.production)
    elif args.action == "stop":
        stop(args.database)
    elif args.action == "migrate":
        migrate()
    else:
        for service in ("backend", "frontend", "localhost-ipv6"):
            print(f"{service}: {'running' if running(service) else 'stopped'}")
