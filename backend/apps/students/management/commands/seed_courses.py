"""
Delete every existing Course (and dependent objects that CASCADE) then insert
the official semester-1/2/3 course catalogue.

Usage (from backend/):
    python manage.py seed_courses
"""

from __future__ import annotations

from django.core.management.base import BaseCommand

from django.db import connection

from apps.students.models import Course

_COURSES: list[tuple[str, str, int]] = [
    # (code, name, semester)
    # ── Semester 1 ───────────────────────────────────────────────
    ("ENG-101",  "Functional English",                                             1),
    ("MTH-101",  "Discrete Structures",                                            1),
    ("PHY-101",  "Applied Physics (Theory)",                                       1),
    ("PHY-101L", "Applied Physics (Lab)",                                          1),
    ("ICT-101",  "Application of Information & Communication Technology (Theory)", 1),
    ("ICT-101L", "Application of Information & Communication Technology (Lab)",    1),
    ("ISL-101",  "Ideology and Constitution of Pakistan",                          1),
    ("QRN-101",  "Understanding of Holy Quran-I",                                  1),
    ("MTH-102",  "Pre-Calculus",                                                   1),
    ("ISL-102",  "Islamic Studies",                                                1),
    # ── Semester 2 ───────────────────────────────────────────────
    ("CS-201",   "Programming Fundamentals (Theory)",                              2),
    ("CS-201L",  "Programming Fundamentals (Lab)",                                 2),
    ("MTH-201",  "Probability & Statistics",                                       2),
    ("ENG-201",  "Expository Writing",                                             2),
    ("CS-202",   "Digital Logic & Design (Theory)",                                2),
    ("CS-202L",  "Digital Logic & Design (Lab)",                                   2),
    ("QRN-201",  "Understanding of Holy Quran-II",                                 2),
    ("MTH-202",  "Calculus & Analytical Geometry",                                 2),
    ("MTH-203",  "Pre-Algebra",                                                    2),
    # ── Semester 3 ───────────────────────────────────────────────
    ("CS-301",   "Object Oriented Programming (Theory)",                           3),
    ("CS-301L",  "Object Oriented Programming (Lab)",                              3),
    ("MTH-301",  "Multivariable Calculus",                                         3),
    ("CS-302",   "Digital Marketing",                                              3),
    ("CS-303",   "Computer Organization & Assembly Language (Theory)",             3),
    ("CS-303L",  "Computer Organization & Assembly Language (Lab)",                3),
    ("MTH-302",  "Linear Algebra",                                                 3),
    ("ENG-301",  "Technical & Business Writing",                                   3),
]


class Command(BaseCommand):
    help = "Clear all courses then seed the official semester-1/2/3 catalogue."

    def handle(self, *args, **options):
        # Disable FK enforcement for SQLite so we can clear dependent rows cleanly
        with connection.cursor() as cur:
            cur.execute("PRAGMA foreign_keys = OFF;")

        try:
            # Clear tables that reference Course to avoid FK violations
            from apps.teachers.models import TeachingAssignment
            from apps.scheduling.models import ScheduledClass
            from apps.attendance.models import AttendanceSession, AttendanceRecord
            from apps.attendance.models import FaceLectureSession, FaceLecturePresence

            FaceLecturePresence.objects.all().delete()
            FaceLectureSession.objects.all().delete()
            AttendanceRecord.objects.all().delete()
            AttendanceSession.objects.all().delete()
            ScheduledClass.objects.all().delete()
            TeachingAssignment.objects.all().delete()

            deleted_count, _ = Course.objects.all().delete()
        finally:
            with connection.cursor() as cur:
                cur.execute("PRAGMA foreign_keys = ON;")

        self.stdout.write(f"Deleted {deleted_count} existing course record(s) (plus dependent scheduled classes, attendance, and assignments).")

        created = 0
        for code, name, sem in _COURSES:
            Course.objects.create(code=code, name=name, semester=sem)
            created += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Created {created} courses "
                f"(Sem 1: {sum(1 for *_, s in _COURSES if s == 1)}, "
                f"Sem 2: {sum(1 for *_, s in _COURSES if s == 2)}, "
                f"Sem 3: {sum(1 for *_, s in _COURSES if s == 3)})."
            )
        )
