"""Administrative commands. Run from the backend directory: python -m app.cli --help."""
import argparse
import getpass
import os

from sqlalchemy import select

from app.core.config import get_settings
from app.database.session import lock, session_scope
from app.models import User
from app.schemas.auth import validate_password
from app.services.auth import create_user, issue_token


def create_admin() -> None:
    email = input("Administrator email: ").strip()
    name = input("Full name: ").strip()
    password = getpass.getpass("Password (at least 10 characters, with letters and numbers): ")
    if password != getpass.getpass("Confirm password: "):
        raise SystemExit("Passwords do not match.")
    validate_password(password)
    with session_scope() as db:
        lock(db, "owner-setup")
        if db.scalar(select(User.id).where(User.role == "admin").limit(1)):
            raise SystemExit("An administrator already exists.")
        create_user(db, email, password, name, role="admin")
    (get_settings().data_dir / "setup-token").unlink(missing_ok=True)
    print("Administrator created.")


def reset_link(email: str) -> None:
    with session_scope() as db:
        user = db.scalar(select(User).where(User.email == email.strip().lower()))
        if not user:
            raise SystemExit("User not found.")
        token = issue_token(db, user, "reset_password", 30)
    path = get_settings().data_dir / "password-reset-link.txt"
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(f"{get_settings().frontend_url.rstrip('/')}/reset-password#token={token}\n")
    print(f"A password reset link valid for 30 minutes was written to {path}. Delete the file after use.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("create-admin", help="Create the initial administrator.")
    reset = sub.add_parser("reset-link", help="Create a password reset link for a user.")
    reset.add_argument("email")
    args = parser.parse_args()
    if args.command == "create-admin":
        create_admin()
    else:
        reset_link(args.email)


if __name__ == "__main__":
    main()
