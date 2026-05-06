from django.urls import path

from .views import DashboardStatsView, StudentAttendanceReportView

urlpatterns = [
    path("dashboard/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path(
        "students/<int:student_id>/attendance/",
        StudentAttendanceReportView.as_view(),
        name="student-attendance-report",
    ),
]
