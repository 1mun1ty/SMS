from rest_framework.routers import DefaultRouter

from .views import CourseViewSet, StudentViewSet

router = DefaultRouter()
router.register("courses", CourseViewSet, basename="course")
router.register("", StudentViewSet, basename="student")

urlpatterns = router.urls
