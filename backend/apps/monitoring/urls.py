from rest_framework.routers import DefaultRouter

from django.urls import path

from .views import (
    AnalyzeImageView,
    LandingPreviewAnalyzeView,
    CameraViewSet,
    DetectionViewSet,
    MonitoringSessionViewSet,
    UnknownIncidentViewSet,
)

router = DefaultRouter()
router.register("cameras", CameraViewSet, basename="camera")
router.register("sessions", MonitoringSessionViewSet, basename="monitoring-session")
router.register("detections", DetectionViewSet, basename="detection")
router.register("unknown-incidents", UnknownIncidentViewSet, basename="unknown-incident")

urlpatterns = router.urls + [
    path("analyze-image/", AnalyzeImageView.as_view(), name="analyze-image"),
    path(
        "preview-analyze/",
        LandingPreviewAnalyzeView.as_view(),
        name="preview-analyze",
    ),
]
