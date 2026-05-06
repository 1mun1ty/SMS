"""
Cameras, monitoring sessions, and per-frame detection records.

A `Camera` represents a physical (or mobile) source of video around the
campus. Each Camera can be one of several `source_type`s, picked based on
what protocol the device speaks:

  webcam   - Local browser webcam (no URL stored; played client-side).
  mjpeg    - Direct MJPEG stream URL, e.g. the Android "IP Webcam" app.
  snapshot - URL that returns a fresh JPEG on every GET (we poll it).
  rtsp     - Standard CCTV RTSP stream. Browsers cannot play RTSP, so
             we transcode to HLS server-side (see ``streaming.py``).

A `MonitoringSession` aggregates detections from a single camera over a
single live run (auto-created on first frame analyzed for that camera).
"""

from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.students.models import Student


class CameraSourceType(models.TextChoices):
    WEBCAM = "webcam", "Browser Webcam"
    MJPEG = "mjpeg", "MJPEG Stream"
    SNAPSHOT = "snapshot", "Snapshot URL"
    RTSP = "rtsp", "RTSP / CCTV"


class Camera(models.Model):
    """A configurable camera source (CCTV, mobile IP cam, or webcam)."""

    name = models.CharField(max_length=120)
    location = models.CharField(
        max_length=200,
        blank=True,
        help_text="Where the camera is physically installed (room, hallway, gate…).",
    )
    source_type = models.CharField(
        max_length=10,
        choices=CameraSourceType.choices,
        default=CameraSourceType.WEBCAM,
    )
    url = models.CharField(
        max_length=500,
        blank=True,
        help_text=(
            "Stream URL. Required for mjpeg / snapshot / rtsp. "
            "Leave blank for browser webcams."
        ),
    )
    username = models.CharField(max_length=120, blank=True)
    password = models.CharField(max_length=120, blank=True)
    is_active = models.BooleanField(default=True)
    detection_enabled = models.BooleanField(
        default=True,
        help_text="When false, the live feed is shown but no AI inference runs.",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cameras",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("name",)

    def __str__(self) -> str:
        return f"{self.name} [{self.source_type}]"

    @property
    def needs_transcode(self) -> bool:
        return self.source_type == CameraSourceType.RTSP

    @property
    def is_browser_native(self) -> bool:
        """Sources the browser can play directly (no FFmpeg needed)."""
        return self.source_type in (
            CameraSourceType.WEBCAM,
            CameraSourceType.MJPEG,
            CameraSourceType.SNAPSHOT,
        )


class SessionType(models.TextChoices):
    LIVE = "live", "Live Camera"
    VIDEO = "video", "Uploaded Video"
    IMAGE = "image", "Single Image"


class SessionStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    PROCESSING = "processing", "Processing"
    COMPLETED = "completed", "Completed"
    FAILED = "failed", "Failed"


class MonitoringSession(models.Model):
    title = models.CharField(max_length=200)
    session_type = models.CharField(
        max_length=10,
        choices=SessionType.choices,
        default=SessionType.LIVE,
    )
    status = models.CharField(
        max_length=12,
        choices=SessionStatus.choices,
        default=SessionStatus.PENDING,
    )
    video_file = models.FileField(
        upload_to="monitoring/videos/", blank=True, null=True
    )
    camera = models.ForeignKey(
        Camera,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sessions",
    )
    started_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="monitoring_sessions",
    )
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-started_at",)

    def __str__(self) -> str:
        return f"{self.title} [{self.session_type}]"


class Detection(models.Model):
    """A single detected person (body or face) in a frame."""

    session = models.ForeignKey(
        MonitoringSession, on_delete=models.CASCADE, related_name="detections"
    )
    camera = models.ForeignKey(
        Camera,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="detections",
    )
    frame_number = models.PositiveIntegerField(default=0)
    timestamp = models.DateTimeField(auto_now_add=True)

    x1 = models.FloatField()
    y1 = models.FloatField()
    x2 = models.FloatField()
    y2 = models.FloatField()
    confidence = models.FloatField()
    detection_type = models.CharField(
        max_length=10,
        choices=[("body", "Body"), ("face", "Face")],
        default="body",
    )

    matched_student = models.ForeignKey(
        Student,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="detections",
    )
    matched_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="face_detections",
        help_text="Generic match: could be a student OR a teacher user.",
    )
    match_score = models.FloatField(null=True, blank=True)

    snapshot = models.ImageField(
        upload_to="monitoring/snapshots/", blank=True, null=True
    )

    class Meta:
        ordering = ("-timestamp",)
        indexes = [
            models.Index(fields=["session", "frame_number"]),
            models.Index(fields=["matched_student"]),
            models.Index(fields=["matched_user"]),
            models.Index(fields=["camera", "-timestamp"]),
        ]

    def __str__(self) -> str:
        who = (
            self.matched_student.roll_number
            if self.matched_student
            else (self.matched_user.email if self.matched_user else "unknown")
        )
        return f"Detection({self.detection_type}, {who}, conf={self.confidence:.2f})"


class UnknownIncident(models.Model):
    """
    A snapshot + analysis report for *unknown* people only (unmatched face and/or body).

    The goal is to keep real-time UI fast while still capturing higher-quality evidence
    for unknown detections that may need manual review or later enrollment.
    """

    camera = models.ForeignKey(
        Camera,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="unknown_incidents",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="unknown_incidents",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    snapshot = models.ImageField(upload_to="monitoring/unknown/", null=True, blank=True)
    annotated_snapshot = models.ImageField(
        upload_to="monitoring/unknown/annotated/", null=True, blank=True
    )

    faces_count = models.PositiveIntegerField(default=0)
    bodies_count = models.PositiveIntegerField(default=0)

    # Store the full ML response for auditing/debugging.
    analysis = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["camera", "-created_at"]),
        ]

    def __str__(self) -> str:
        cam = self.camera.name if self.camera else "no-camera"
        return f"UnknownIncident({cam}, faces={self.faces_count}, bodies={self.bodies_count})"
