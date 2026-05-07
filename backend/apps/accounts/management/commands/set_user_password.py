"""
Development helper: set a user's password by email and ensure is_active=True.

Usage (from backend/ with Django env active):
    python manage.py set_user_password ali@sma.com "YourNewPassword123"

Remove or restrict this command in production deployments.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

User = get_user_model()


class Command(BaseCommand):
    help = "Set password for a user by email (dev troubleshooting)."

    def add_arguments(self, parser):
        parser.add_argument("email", type=str, help="User email (case-insensitive match)")
        parser.add_argument("password", type=str, help="New plain-text password")

    def handle(self, *args, **options):
        raw_email = options["email"].strip()
        password = options["password"]

        qs = User.objects.filter(email__iexact=raw_email)
        if not qs.exists():
            self.stderr.write(
                self.style.ERROR(f"No user with email matching {raw_email!r}.")
            )
            self.stdout.write("Sample users in DB (up to 15):")
            for u in User.objects.order_by("email").values_list(
                "email", "username", "is_active", named=False
            )[:15]:
                self.stdout.write(f"  email={u[0]!r} username={u[1]!r} active={u[2]}")
            return

        user = qs.first()
        user.set_password(password)
        user.is_active = True
        user.save(update_fields=["password", "is_active"])
        self.stdout.write(
            self.style.SUCCESS(
                f"Password set for {user.email!r} (username={user.username!r}). "
                "Log in with that email or username."
            )
        )
