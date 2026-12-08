import argparse
import asyncio
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.database.session import AsyncSessionLocal
from app.models.models import AuditLog, User
from app.schemas.schemas import UserRegisterRequest
from app.security.auth import hash_password, verify_password


async def setup_admin(username: str) -> str:
    normalized_username = username.strip().lower()
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.username == normalized_username))
        ).scalar_one_or_none()
        if user:
            password = getpass("Enter that account's current password (input hidden): ")
            if not user.is_active or not verify_password(password, user.hashed_password):
                return "Account not found, inactive, or password did not match; no changes were made."
            user.role = "admin"
            db.add(
                AuditLog(
                    user_id=user.id,
                    action="admin.role_granted",
                    resource_type="user",
                    resource_id=user.id,
                    metadata_json={"source": "local_admin_setup"},
                )
            )
            await db.commit()
            return f"Administrator access granted to {normalized_username}."

        email = input("Email address for the new administrator: ").strip()
        full_name = input("Full name: ").strip()
        password = getpass("Choose a password (input hidden): ")
        confirmation = getpass("Confirm password (input hidden): ")
        if password != confirmation:
            return "Passwords did not match; no account was created."
        if len(password.encode("utf-8")) > 72:
            return "Password is too long; use no more than 72 UTF-8 bytes."

        try:
            user_data = UserRegisterRequest(
                email=email,
                username=normalized_username,
                full_name=full_name,
                password=password,
            )
        except ValidationError:
            return "Invalid email, username, name, or password length; no account was created."

        user = User(
            email=str(user_data.email).lower(),
            username=user_data.username.lower(),
            full_name=user_data.full_name.strip(),
            hashed_password=hash_password(user_data.password),
            role="admin",
        )
        db.add(user)
        try:
            await db.flush()
            db.add(
                AuditLog(
                    user_id=user.id,
                    action="admin.account_created",
                    resource_type="user",
                    resource_id=user.id,
                    metadata_json={"source": "local_admin_setup"},
                )
            )
            await db.commit()
        except IntegrityError:
            await db.rollback()
            return "That email or username is already registered; no account was created."
        return f"Administrator account created for {normalized_username}."


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Promote an existing account or securely create a local administrator."
    )
    parser.add_argument("username", help="Username for the administrator account")
    args = parser.parse_args()
    print(asyncio.run(setup_admin(args.username)))


if __name__ == "__main__":
    main()
