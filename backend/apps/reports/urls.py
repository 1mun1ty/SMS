from django.urls import path

from .views import (
    AdminOverviewView,
    AdminAttendanceAnalyticsView,
    DashboardStatsView,
    StudentAttendanceReportView,
    TeacherAttendanceAnalyticsView,
)

urlpatterns = [
    path(
        "dashboard/",
        DashboardStatsView.as_view(),
        name="dashboard-stats",
    ),
    path(
        "admin-overview/",
        AdminOverviewView.as_view(),
        name="admin-overview",
    ),

    path(
        "teacher/attendance/",
        TeacherAttendanceAnalyticsView.as_view(),
        name="teacher-attendance-analytics",
    ),

    path(
        "admin/attendance/",
        AdminAttendanceAnalyticsView.as_view(),
        name="admin-attendance-analytics",
    ),

    path(
        "students/<int:student_id>/attendance/",
        StudentAttendanceReportView.as_view(),
        name="student-attendance-report",
    ),
]
