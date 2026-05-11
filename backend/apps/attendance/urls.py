from rest_framework.routers import DefaultRouter

from .views import (
    AttendanceRecordViewSet,
    AttendanceSessionViewSet,
    FaceLectureSessionViewSet,
)

router = DefaultRouter()
router.register("sessions", AttendanceSessionViewSet, basename="attendance-session")
router.register("records", AttendanceRecordViewSet, basename="attendance-record")
router.register(
    "face-lectures",
    FaceLectureSessionViewSet,
    basename="face-lecture-session",
)

urlpatterns = router.urls
