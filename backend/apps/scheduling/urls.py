from rest_framework.routers import DefaultRouter

from .views import NotificationViewSet, RoomViewSet, ScheduledClassViewSet, SectionViewSet

router = DefaultRouter()
router.register("rooms", RoomViewSet, basename="room")
router.register("sections", SectionViewSet, basename="section")
router.register(
    "scheduled-classes",
    ScheduledClassViewSet,
    basename="scheduled-class",
)
router.register("notifications", NotificationViewSet, basename="notification")

urlpatterns = router.urls
