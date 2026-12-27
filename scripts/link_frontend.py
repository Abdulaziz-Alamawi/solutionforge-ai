"""Keep frontend dependencies and build output outside the synced project folder."""
import os
import subprocess
from pathlib import Path

from local_db import data_dir

ROOT = Path(__file__).resolve().parents[1]


def link(source: Path, target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    if source.exists() or source.is_symlink():
        if source.resolve() == target.resolve():
            return
        raise SystemExit(f"{source} already exists and is not linked to {target}. Move it before continuing.")
    if os.name == "nt":
        subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(source), str(target)],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    else:
        source.symlink_to(target, target_is_directory=True)
    print(f"Linked {source.name} to {target}")


def main() -> None:
    base = data_dir() / "frontend"
    link(ROOT / "frontend" / "node_modules", base / "node_modules")
    link(ROOT / "frontend" / ".next", base / ".next")


if __name__ == "__main__":
    main()
