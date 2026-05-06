from __future__ import annotations

from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from apps.accounts.permissions import IsAdminOrTeacher

from .models import AttendanceRecord, AttendanceSession
from .serializers import AttendanceRecordSerializer, AttendanceSessionSerializer


class AttendanceSessionViewSet(viewsets.ModelViewSet):
    queryset = AttendanceSession.objects.select_related("course", "teacher")
    serializer_class = AttendanceSessionSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = ("course", "date", "teacher")
    search_fields = ("course__code", "course__name", "location")
    ordering_fields = ("date", "start_time", "created_at")

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"):
            return [IsAuthenticated(), IsAdminOrTeacher()]
        return super().get_permissions()


class AttendanceRecordViewSet(viewsets.ModelViewSet):
    queryset = AttendanceRecord.objects.select_related(
        "session", "student", "student__user"
    )
    serializer_class = AttendanceRecordSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = ("session", "student", "status")
    ordering_fields = ("marked_at",)

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"):
            return [IsAuthenticated(), IsAdminOrTeacher()]
        return super().get_permissions()
