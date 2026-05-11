from django.urls import path

from .views import (
    DashboardStatsView,
    StudentAttendanceReportView,
    TeacherAttendanceAnalyticsView,
)

urlpatterns = [
    path("dashboard/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path(
        "teacher/attendance/",
        TeacherAttendanceAnalyticsView.as_view(),
        name="teacher-attendance-analytics",
    ),
    path(
        "students/<int:student_id>/attendance/",
        StudentAttendanceReportView.as_view(),
        name="student-attendance-report",
    ),
]
