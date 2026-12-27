"""Install isolated dependencies and initialize local SolutionForge AI data."""
import os
import shutil
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from local_db import data_dir  # noqa: E402


def run(args, cwd=ROOT, env=None):
    print(">", " ".join(str(a) for a in args), flush=True)
    subprocess.run([str(a) for a in args], cwd=cwd, env=env, check=True)


def main():
    if sys.version_info < (3, 12):
        raise SystemExit("Python 3.12 or later is required.")
    base = data_dir()
    base.mkdir(parents=True, exist_ok=True)
    env_dir = base / "venv"
    py = env_dir / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not py.exists():
        venv.EnvBuilder(with_pip=True).create(env_dir)
    env = os.environ.copy()
    env["PIP_CACHE_DIR"] = str(base / "cache" / "pip")
    env["npm_config_cache"] = str(base / "cache" / "npm")
    run([py, "-m", "pip", "install", "-r", ROOT / "backend" / "requirements-dev.txt"], env=env)
    run([py, ROOT / "scripts" / "link_frontend.py"])
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit("Node.js and npm are required. Install Node.js 22 or later.")
    frontend = ROOT / "frontend"
    command = "ci" if (frontend / "package-lock.json").exists() else "install"
    # npm may replace directory junctions. Install into a separate location and link afterward
    # only when the existing installation is absent.
    run([npm, command], cwd=frontend, env=env)
    restore_frontend_link()
    run([py, ROOT / "scripts" / "local_db.py", "start"])
    run([py, "-m", "alembic", "upgrade", "head"], cwd=ROOT / "backend")
    print("Setup complete. Start the application with:")
    print(f'  "{py}" "{ROOT / "scripts" / "dev.py"}" start')


def restore_frontend_link():
    from link_frontend import link

    source = ROOT / "frontend" / "node_modules"
    target = data_dir() / "frontend" / "node_modules"
    if source.is_symlink() or (hasattr(source, "is_junction") and source.is_junction()):
        return
    if source.exists():
        if target.exists() and not any(target.iterdir()):
            target.rmdir()
        if target.exists():
            raise SystemExit(f"Both {source} and {target} contain dependencies. Resolve this before continuing.")
        shutil.move(str(source), str(target))
    link(source, target)


if __name__ == "__main__":
    main()
