from __future__ import annotations

from django.core.validators import FileExtensionValidator
from rest_framework import serializers

from .capture import server_transport_for_camera
from .models import Camera, CameraSourceType, Detection, MonitoringSession, UnknownIncident


class CameraSerializer(serializers.ModelSerializer):
    needs_transcode = serializers.BooleanField(read_only=True)
    is_browser_native = serializers.BooleanField(read_only=True)
    created_by_email = serializers.SerializerMethodField()
    server_transport = serializers.SerializerMethodField()

    class Meta:
        model = Camera
        fields = (
            "id",
            "name",
            "location",
            "source_type",
            "url",
            "username",
            "password",
            "is_active",
            "detection_enabled",
            "needs_transcode",
            "is_browser_native",
            "server_transport",
            "created_by",
            "created_by_email",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_by", "created_at", "updated_at")
        extra_kwargs = {
            "password": {"write_only": True},
            "username": {"required": False, "allow_blank": True},
        }

    def get_created_by_email(self, obj: Camera) -> str | None:
        return obj.created_by.email if obj.created_by else None

    def get_server_transport(self, obj: Camera) -> str | None:
        eff = server_transport_for_camera(obj)
        if eff is None:
            return None
        return eff.value if isinstance(eff, CameraSourceType) else str(eff)

    def validate(self, attrs):
        source = attrs.get("source_type") or getattr(
            self.instance, "source_type", None
        )
        url = attrs.get("url", getattr(self.instance, "url", ""))
        if source != CameraSourceType.WEBCAM and not url:
            raise serializers.ValidationError(
                {"url": "URL is required for this camera type."}
            )
        if source == CameraSourceType.RTSP and url and not url.lower().startswith(
            ("rtsp://", "rtsps://")
        ):
            raise serializers.ValidationError(
                {"url": "RTSP cameras must use rtsp:// or rtsps:// URLs."}
            )
        if source in (CameraSourceType.MJPEG, CameraSourceType.SNAPSHOT) and url:
            if not url.lower().startswith(("http://", "https://")):
                raise serializers.ValidationError(
                    {"url": f"{source} cameras must use http(s) URLs."}
                )
        return attrs


class MonitoringSessionSerializer(serializers.ModelSerializer):
    detection_count = serializers.SerializerMethodField()
    camera_name = serializers.SerializerMethodField()

    class Meta:
        model = MonitoringSession
        fields = (
            "id",
            "title",
            "session_type",
            "status",
            "video_file",
            "camera",
            "camera_name",
            "started_by",
            "started_at",
            "ended_at",
            "detection_count",
        )
        read_only_fields = (
            "id",
            "started_at",
            "started_by",
            "detection_count",
            "camera_name",
        )

    def get_detection_count(self, obj: MonitoringSession) -> int:
        return obj.detections.count()

    def get_camera_name(self, obj: MonitoringSession) -> str | None:
        return obj.camera.name if obj.camera else None


class DetectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Detection
        fields = (
            "id",
            "session",
            "camera",
            "frame_number",
            "timestamp",
            "x1",
            "y1",
            "x2",
            "y2",
            "confidence",
            "detection_type",
            "matched_student",
            "matched_user",
            "match_score",
            "snapshot",
        )
        read_only_fields = ("id", "timestamp")


class LandingPreviewAnalyzeSerializer(serializers.Serializer):
    """Public landing hero: single image, detection only (no persistence)."""

    image = serializers.ImageField(
        validators=[
            FileExtensionValidator(
                allowed_extensions=("jpg", "jpeg", "png", "webp", "gif"),
            ),
        ],
    )

    def validate_image(self, value):
        limit = 8 * 1024 * 1024
        if value.size > limit:
            raise serializers.ValidationError("Image too large (max 8 MB).")
        return value


class AnalyzeImageSerializer(serializers.Serializer):
    """Upload a single image for face+body detection.

    If ``camera`` is provided the matched detections are persisted to a
    live MonitoringSession for that camera (auto-created today).
    """

    image = serializers.ImageField()
    match_faces = serializers.BooleanField(default=True)
    camera = serializers.PrimaryKeyRelatedField(
        queryset=Camera.objects.all(), required=False, allow_null=True
    )
    persist = serializers.BooleanField(default=True)


class UnknownIncidentCreateSerializer(serializers.Serializer):
    image = serializers.ImageField()
    camera = serializers.PrimaryKeyRelatedField(
        queryset=Camera.objects.all(), required=False, allow_null=True
    )


class UnknownIncidentSerializer(serializers.ModelSerializer):
    snapshot = serializers.SerializerMethodField()
    annotated_snapshot = serializers.SerializerMethodField()

    class Meta:
        model = UnknownIncident
        fields = (
            "id",
            "camera",
            "created_by",
            "created_at",
            "snapshot",
            "annotated_snapshot",
            "faces_count",
            "bodies_count",
            "analysis",
        )
        read_only_fields = fields

    def get_snapshot(self, obj: UnknownIncident) -> str | None:
        req = self.context.get("request")
        if not obj.snapshot:
            return None
        try:
            url = obj.snapshot.url
            return req.build_absolute_uri(url) if req else url
        except Exception:
            return None

    def get_annotated_snapshot(self, obj: UnknownIncident) -> str | None:
        req = self.context.get("request")
        if not obj.annotated_snapshot:
            return None
        try:
            url = obj.annotated_snapshot.url
            return req.build_absolute_uri(url) if req else url
        except Exception:
            return None
