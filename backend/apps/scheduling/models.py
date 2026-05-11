from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.students.models import Course, Section
from apps.teachers.models import Teacher


class Room(models.Model):
    """Physical classroom / lab."""

    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=150, blank=True)
    building = models.CharField(max_length=100, blank=True)
    capacity = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("code",)

    def __str__(self) -> str:
        return self.code


class ScheduledClass(models.Model):
    """
    Weekly recurring slot: one meeting per week on day_of_week at start_time–end_time.
    """

    class Weekday(models.IntegerChoices):
        MONDAY = 0, "Monday"
        TUESDAY = 1, "Tuesday"
        WEDNESDAY = 2, "Wednesday"
        THURSDAY = 3, "Thursday"
        FRIDAY = 4, "Friday"
        SATURDAY = 5, "Saturday"
        SUNDAY = 6, "Sunday"

    section = models.ForeignKey(
        Section,
        on_delete=models.CASCADE,
        related_name="scheduled_classes",
    )
    room = models.ForeignKey(
        Room,
        on_delete=models.PROTECT,
        related_name="scheduled_classes",
    )
    teacher = models.ForeignKey(
        Teacher,
        on_delete=models.CASCADE,
        related_name="scheduled_classes",
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="scheduled_classes",
    )
    title = models.CharField(
        max_length=200,
        blank=True,
        help_text="Used when no course is linked.",
    )
    day_of_week = models.PositiveSmallIntegerField(choices=Weekday.choices)
    start_time = models.TimeField()
    end_time = models.TimeField()
    classroom_camera = models.ForeignKey(
        "monitoring.Camera",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="scheduled_classes",
        help_text=(
            "Which Live Monitor camera feed to use for automatic face attendance "
            "during this slot (same Camera row as surveillance tiles)."
        ),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("day_of_week", "start_time")

    def __str__(self) -> str:
        return f"{self.display_subject()} · {self.get_day_of_week_display()} {self.start_time}"

    def display_subject(self) -> str:
        if self.course_id:
            return f"{self.course.code} — {self.course.name}"
        return self.title or "Class"


class StudentNotification(models.Model):
    """In-portal notification for a student user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="portal_notifications",
    )
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True)
    link = models.CharField(max_length=500, blank=True)
    scheduled_class = models.ForeignKey(
        ScheduledClass,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notifications",
    )
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)

    def __str__(self) -> str:
        return f"{self.user_id}: {self.title}"
