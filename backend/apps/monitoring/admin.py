from django.contrib import admin

from .models import Camera, Detection, MonitoringSession


@admin.register(Camera)
class CameraAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "location",
        "source_type",
        "is_active",
        "detection_enabled",
        "created_by",
        "created_at",
    )
    list_filter = ("source_type", "is_active", "detection_enabled")
    search_fields = ("name", "location", "url")
    readonly_fields = ("created_at", "updated_at")


@admin.register(MonitoringSession)
class MonitoringSessionAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "session_type",
        "status",
        "camera",
        "started_by",
        "started_at",
    )
    list_filter = ("session_type", "status", "camera")
    search_fields = ("title",)


@admin.register(Detection)
class DetectionAdmin(admin.ModelAdmin):
    list_display = (
        "camera",
        "session",
        "frame_number",
        "detection_type",
        "confidence",
        "matched_student",
        "matched_user",
        "match_score",
        "timestamp",
    )
    list_filter = ("detection_type", "camera", "session")
    search_fields = (
        "camera__name",
        "matched_student__roll_number",
        "matched_user__email",
    )
