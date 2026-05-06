from __future__ import annotations

from django.db.models import Count, Q
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.attendance.models import AttendanceRecord, AttendanceStatus
from apps.monitoring.models import Detection, MonitoringSession
from apps.students.models import Student


class DashboardStatsView(APIView):
    """Top-level counters for the admin dashboard."""

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        return Response(
            {
                "students": Student.objects.count(),
                "monitoring_sessions": MonitoringSession.objects.count(),
                "detections": Detection.objects.count(),
                "attendance_records": AttendanceRecord.objects.count(),
                "attendance_breakdown": {
                    "present": AttendanceRecord.objects.filter(
                        status=AttendanceStatus.PRESENT
                    ).count(),
                    "absent": AttendanceRecord.objects.filter(
                        status=AttendanceStatus.ABSENT
                    ).count(),
                    "late": AttendanceRecord.objects.filter(
                        status=AttendanceStatus.LATE
                    ).count(),
                },
            }
        )


class StudentAttendanceReportView(APIView):
    """Attendance summary for a single student (used by student portal)."""

    permission_classes = (IsAuthenticated,)

    def get(self, request, student_id: int):
        qs = AttendanceRecord.objects.filter(student_id=student_id)
        totals = qs.aggregate(
            total=Count("id"),
            present=Count("id", filter=Q(status=AttendanceStatus.PRESENT)),
            absent=Count("id", filter=Q(status=AttendanceStatus.ABSENT)),
            late=Count("id", filter=Q(status=AttendanceStatus.LATE)),
        )
        total = totals["total"] or 0
        present = (totals["present"] or 0) + (totals["late"] or 0)
        percentage = (present / total * 100) if total else 0.0
        return Response(
            {
                "student_id": student_id,
                "totals": totals,
                "attendance_percentage": round(percentage, 2),
            }
        )
