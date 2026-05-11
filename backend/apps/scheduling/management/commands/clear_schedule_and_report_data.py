"""
Remove all timetable slots and attendance/report inputs derived from them.

Deletes (in order): FaceLecturePresence, FaceLectureSession, AttendanceRecord,
AttendanceSession, portal notifications tied to a scheduled class, ScheduledClass.

Does not remove: users, students, teachers, courses, sections, rooms, cameras,
or monitoring sessions.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.attendance.models import (
    AttendanceRecord,
    AttendanceSession,
    FaceLecturePresence,
    FaceLectureSession,
)
from apps.scheduling.models import ScheduledClass, StudentNotification


class Command(BaseCommand):
    help = "Clear scheduled classes and all related face + manual attendance data."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--yes",
            action="store_true",
            help="Confirm destructive delete (required).",
        )

    def handle(self, *args, **options) -> None:
        if not options["yes"]:
            self.stdout.write(
                self.style.WARNING(
                    "This will delete all ScheduledClass rows and related attendance. "
                    "Re-run with --yes to confirm.",
                ),
            )
            return

        with transaction.atomic():
            n_pres = FaceLecturePresence.objects.count()
            FaceLecturePresence.objects.all().delete()

            n_fls = FaceLectureSession.objects.count()
            FaceLectureSession.objects.all().delete()

            n_rec = AttendanceRecord.objects.count()
            AttendanceRecord.objects.all().delete()

            n_sess = AttendanceSession.objects.count()
            AttendanceSession.objects.all().delete()

            n_notif = StudentNotification.objects.exclude(
                scheduled_class=None,
            ).count()
            StudentNotification.objects.exclude(scheduled_class=None).delete()

            n_sc = ScheduledClass.objects.count()
            ScheduledClass.objects.all().delete()

        self.stdout.write(
            self.style.SUCCESS(
                f"Cleared: {n_pres} face presences, {n_fls} face lecture sessions, "
                f"{n_rec} manual records, {n_sess} manual sessions, "
                f"{n_notif} class-linked notifications, {n_sc} scheduled classes."
            ),
        )
