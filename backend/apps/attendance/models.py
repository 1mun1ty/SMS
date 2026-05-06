"""Attendance sessions + individual student attendance records."""

from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.students.models import Course, Student


class AttendanceStatus(models.TextChoices):
    PRESENT = "present", "Present"
    ABSENT = "absent", "Absent"
    LATE = "late", "Late"


class AttendanceSession(models.Model):
    """A scheduled class session for which attendance is being tracked."""

    course = models.ForeignKey(
        Course, on_delete=models.CASCADE, related_name="attendance_sessions"
    )
    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField(null=True, blank=True)
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="attendance_sessions",
    )
    location = models.CharField(max_length=150, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-date", "-start_time")
        unique_together = ("course", "date", "start_time")

    def __str__(self) -> str:
        return f"{self.course.code} @ {self.date} {self.start_time}"


class AttendanceRecord(models.Model):
    """A single student's attendance entry for a session."""

    session = models.ForeignKey(
        AttendanceSession, on_delete=models.CASCADE, related_name="records"
    )
    student = models.ForeignKey(
        Student, on_delete=models.CASCADE, related_name="attendance_records"
    )
    status = models.CharField(
        max_length=10,
        choices=AttendanceStatus.choices,
        default=AttendanceStatus.ABSENT,
    )
    marked_at = models.DateTimeField(auto_now_add=True)
    confidence = models.FloatField(
        null=True,
        blank=True,
        help_text="Face match confidence (0-1) if marked via face recognition.",
    )
    detected_image = models.ImageField(
        upload_to="attendance/detections/", blank=True, null=True
    )
    marked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="attendance_marked",
    )

    class Meta:
        ordering = ("-marked_at",)
        unique_together = ("session", "student")

    def __str__(self) -> str:
        return f"{self.student.roll_number} - {self.session} ({self.status})"
