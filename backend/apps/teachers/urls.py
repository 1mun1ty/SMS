from rest_framework.routers import DefaultRouter

from .views import TeacherViewSet, TeachingAssignmentViewSet

router = DefaultRouter()
router.register("teaching-assignments", TeachingAssignmentViewSet, basename="teaching-assignment")
router.register("", TeacherViewSet, basename="teacher")

urlpatterns = router.urls
