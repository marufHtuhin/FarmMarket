"""Change the password of every demo account at once.

Run from the backend/ directory with DATABASE_URL pointing at the
target database (local SQLite by default, TiDB when DATABASE_URL is
set in the environment / .env):

    python change_demo_passwords.py

Prompts for the new password twice (hidden input), then updates
password_hash for every user whose email ends with @farmmarket.demo.
Real user accounts are never touched. The new password is not stored
anywhere except as a bcrypt hash in the database.
"""

import getpass
import sys

from app.database import SessionLocal
from app import models
from app.security import hash_password

DEMO_DOMAIN = "@farmmarket.demo"


def main() -> int:
    password = getpass.getpass("New demo password: ")
    if len(password) < 8:
        print("Password must be at least 8 characters.")
        return 1
    confirm = getpass.getpass("Confirm new demo password: ")
    if password != confirm:
        print("Passwords do not match. Nothing changed.")
        return 1

    db = SessionLocal()
    try:
        users = (
            db.query(models.User)
            .filter(models.User.email.like(f"%{DEMO_DOMAIN}"))
            .all()
        )
        if not users:
            print(f"No {DEMO_DOMAIN} accounts found. Nothing changed.")
            return 1
        hashed = hash_password(password)
        for user in users:
            user.password_hash = hashed
        db.commit()
        print(f"Updated {len(users)} demo account(s):")
        for user in users:
            print(f"  {user.email} ({user.role})")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
