"""
Create fixed local-dev users (admin, teacher, student) with profiles.

Usage (from backend dir):
    python manage.py seed_demo_accounts

Optional:
    python manage.py seed_demo_accounts --password MySecurePass123

Safe to run multiple times: updates passwords / ensures profiles exist.
Do not use these credentials in production.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.accounts.models import Role
from apps.students.models import Section, Student
from apps.teachers.models import Teacher

User = get_user_model()

_DEFAULT_PASSWORD = "demo12345"

_DEMO_USERS: tuple[dict, ...] = (
    {
        "email": "admin.demo@localhost",
        "username": "demo_admin",
        "first_name": "Demo",
        "last_name": "Admin",
        "role": Role.ADMIN,
        "is_staff": True,
        "is_superuser": True,
    },
    {
        "email": "teacher.demo@localhost",
        "username": "demo_teacher",
        "first_name": "Demo",
        "last_name": "Teacher",
        "role": Role.TEACHER,
        "is_staff": False,
        "is_superuser": False,
        "employee_id": "FAC-DEMO-0001",
        "department": "Artificial Intelligence",
    },
    {
        "email": "student.demo@localhost",
        "username": "demo_student",
        "first_name": "Demo",
        "last_name": "Student",
        "role": Role.STUDENT,
        "is_staff": False,
        "is_superuser": False,
        "roll_number": "DEMO-BSAI-001",
        "department": "Artificial Intelligence",
        "program": "BSAI",
        "batch_year": 2026,
        "season": Student.Season.FALL,
        "semester": 1,
        "section_label": "A",
    },
)


class Command(BaseCommand):
    help = "Seed demo admin / teacher / student accounts for local testing."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--password",
            default=_DEFAULT_PASSWORD,
            help=f"Password for all demo users (default: {_DEFAULT_PASSWORD}).",
        )

    def handle(self, *args, **options):
        raw_pw = options["password"]
        if len(raw_pw) < 8:
            self.stderr.write(
                self.style.ERROR("Password must be at least 8 characters."),
            )
            return

        section_demo = Section.objects.filter(
            department="Artificial Intelligence",
            program="BSAI",
            batch_year=2026,
            season="FA",
            semester=1,
            label="A",
        ).first()
        if section_demo is None:
            section_demo = Section.objects.create(
                department="Artificial Intelligence",
                program="BSAI",
                batch_year=2026,
                season="FA",
                semester=1,
                label="A",
                max_students=40,
            )
            self.stdout.write(self.style.SUCCESS("Created demo Section A (BSAI 2026 FA S1)."))

        for spec in _DEMO_USERS:
            email = spec["email"]
            username = spec["username"]
            user = User.objects.filter(email__iexact=email).first()
            if user is None:
                user = User.objects.filter(username__iexact=username).first()
            created = user is None
            if created:
                user = User(
                    email=email,
                    username=username,
                    first_name=spec["first_name"],
                    last_name=spec["last_name"],
                    role=spec["role"],
                    is_staff=spec["is_staff"],
                    is_superuser=spec["is_superuser"],
                    is_active=True,
                    portal_password_configured=True,
                )
            else:
                user.email = email
                user.username = username
                user.first_name = spec["first_name"]
                user.last_name = spec["last_name"]
                user.role = spec["role"]
                user.is_staff = spec["is_staff"]
                user.is_superuser = spec["is_superuser"]
                user.is_active = True
                user.portal_password_configured = True

            user.set_password(raw_pw)
            user.save()

            action = "Created" if created else "Updated"
            self.stdout.write(self.style.SUCCESS(f"{action} user: {email} ({spec['role']})"))

            if spec["role"] == Role.TEACHER:
                Teacher.objects.get_or_create(
                    user=user,
                    defaults={
                        "employee_id": spec["employee_id"],
                        "department": spec["department"],
                        "designation": Teacher.Designation.LECTURER,
                    },
                )
                self.stdout.write(f"  Teacher profile: {spec['employee_id']}")

            if spec["role"] == Role.STUDENT:
                Student.objects.get_or_create(
                    user=user,
                    defaults={
                        "roll_number": spec["roll_number"],
                        "department": spec["department"],
                        "program": spec["program"],
                        "batch_year": spec["batch_year"],
                        "season": spec["season"],
                        "semester": spec["semester"],
                        "section": section_demo,
                    },
                )
                st = Student.objects.get(user=user)
                if st.section_id != section_demo.id:
                    st.section = section_demo
                    st.save(update_fields=["section"])
                self.stdout.write(f"  Student profile: {spec['roll_number']} -> Section A")

        self.stdout.write("")
        self.stdout.write(
            self.style.WARNING("Local demo only - change passwords before any deployment."),
        )
        self.stdout.write(f"  Password (all three): {raw_pw}")
        self.stdout.write("  Admin:   admin.demo@localhost")
        self.stdout.write("  Teacher: teacher.demo@localhost")
        self.stdout.write("  Student: student.demo@localhost")
