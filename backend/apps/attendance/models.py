"""Attendance sessions + individual student attendance records."""

from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.students.models import Course, Student


class FaceLectureSession(models.Model):
    """
    One live run of face-based attendance for a scheduled weekly class occurrence.

    Teacher selects a camera; the client sends periodic frames (ticks). Each matched
    roster student accumulates ``recognized_seconds``. On finalize, presence is
    decided against ``threshold_ratio`` of the effective session duration.
    """

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        FINALIZED = "finalized", "Finalized"
        CANCELLED = "cancelled", "Cancelled"

    scheduled_class = models.ForeignKey(
        "scheduling.ScheduledClass",
        on_delete=models.CASCADE,
        related_name="face_lecture_sessions",
    )
    camera = models.ForeignKey(
        "monitoring.Camera",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="face_lecture_sessions",
    )
    session_date = models.DateField(db_index=True)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.ACTIVE,
        db_index=True,
    )
    threshold_ratio = models.FloatField(
        default=0.65,
        help_text="Required fraction of effective duration with a positive face match (e.g. 0.65 = 65%).",
    )
    planned_duration_seconds = models.PositiveIntegerField(
        default=3600,
        help_text="Scheduled slot length from timetable (start→end).",
    )
    attendance_eligible_started_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Set on first successful face tick (after ML). Denominator uses time since here when set.",
    )
    last_attendance_tick_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Last successful face or manual-credit tick, for idle-gap subtraction.",
    )
    idle_seconds_excluded = models.FloatField(
        default=0,
        help_text="Seconds trimmed from the attendance wall clock when ticks pause beyond the gap threshold.",
    )

    class Meta:
        ordering = ("-started_at",)
        indexes = [
            models.Index(
                fields=("scheduled_class", "session_date", "status"),
            ),
        ]

    def __str__(self) -> str:
        return f"Face lecture {self.scheduled_class_id} @ {self.session_date} ({self.status})"


class FaceLecturePresence(models.Model):
    """Per-student cumulative recognition time within one face lecture session."""

    class TeacherAckReason(models.TextChoices):
        UNKNOWN_FACE = "unknown_face", "Unknown face (not in gallery)"
        COVERED_MASK = "covered_mask", "Face covered — mask"
        COVERED_HIJAB = "covered_hijab", "Face covered — hijab"
        COVERED_BURQA = "covered_burqa", "Face covered — burqa / full veil"
        OTHER = "other", "Other — teacher verified"

    session = models.ForeignKey(
        FaceLectureSession,
        on_delete=models.CASCADE,
        related_name="presences",
    )
    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="face_lecture_presences",
    )
    recognized_seconds = models.FloatField(default=0)
    finalized_present = models.BooleanField(null=True, blank=True)
    finalized_ratio = models.FloatField(null=True, blank=True)
    teacher_ack_reason = models.CharField(
        max_length=24,
        blank=True,
        default="",
        choices=TeacherAckReason.choices,
    )
    teacher_presence_ack = models.BooleanField(default=False)
    teacher_tagged_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("student__roll_number",)
        unique_together = (("session", "student"),)

    def __str__(self) -> str:
        return f"{self.student.roll_number} · {self.session_id}"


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
