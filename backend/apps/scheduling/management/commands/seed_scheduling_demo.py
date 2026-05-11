"""
Create sample rooms and courses so teachers can test class scheduling without
manual admin entry.

Usage (from backend dir):
    python manage.py seed_scheduling_demo

Safe to run multiple times (get_or_create by code).
"""

from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import DatabaseError, IntegrityError

from apps.scheduling.models import Room
from apps.students.models import Course

_DEFAULT_ROOMS: tuple[tuple[str, str, str, int], ...] = (
    ("DEMO-101", "Demo lecture hall", "Main Campus", 60),
    ("DEMO-102", "Demo classroom", "Main Campus", 45),
    ("LAB-TEST-A", "Test laboratory", "Engineering Block", 35),
)

_DEFAULT_COURSES: tuple[tuple[str, str, str], ...] = (
    ("DEMO101", "Introduction to Demo Studies", "Sample course for scheduling tests."),
    ("DEMO102", "Applied Testing Workshop", "Hands-on test scenarios."),
    ("LAB201", "Laboratory Practice", "Lab sessions and demos."),
)


class Command(BaseCommand):
    help = "Seed demo rooms and courses for class scheduling / UI testing."

    def handle(self, *args, **options):
        rooms_created = 0
        for code, name, building, cap in _DEFAULT_ROOMS:
            _, created = Room.objects.get_or_create(
                code=code,
                defaults={
                    "name": name,
                    "building": building,
                    "capacity": cap,
                },
            )
            if created:
                rooms_created += 1
                self.stdout.write(self.style.SUCCESS(f"Room: {code}"))
            else:
                self.stdout.write(f"Room exists: {code}")

        courses_created = 0
        for code, name, desc in _DEFAULT_COURSES:
            try:
                _, created = Course.objects.get_or_create(
                    code=code,
                    defaults={
                        "name": name,
                        "description": desc,
                        "catalog_department": "Demo",
                    },
                )
            except (IntegrityError, DatabaseError) as exc:
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipped course {code} ({exc}). "
                        "Create courses via admin if your DB has extra required fields.",
                    ),
                )
                continue
            if created:
                courses_created += 1
                self.stdout.write(self.style.SUCCESS(f"Course: {code}"))
            else:
                self.stdout.write(f"Course exists: {code}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Done. Created {rooms_created} room(s), {courses_created} course(s).",
            ),
        )
