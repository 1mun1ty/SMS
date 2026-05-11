from __future__ import annotations

import json

from django.conf import settings
from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import Role
from apps.accounts.permissions import IsAdminOrTeacher
from .face_lecture import (
    apply_manual_credit_seconds,
    apply_tick,
    coerce_manual_credit_student_ids,
    finalize_face_lecture_session,
    tick_face_lecture_server_camera,
)
from .models import AttendanceRecord, AttendanceSession, FaceLectureSession
from .serializers import (
    AttendanceRecordSerializer,
    AttendanceSessionSerializer,
    CreateFaceLectureSessionSerializer,
    FaceLectureSessionSerializer,
)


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


class FaceLectureSessionViewSet(viewsets.GenericViewSet):
    """Start / tick / finalize face-based attendance for a scheduled class."""

    permission_classes = (IsAuthenticated, IsAdminOrTeacher)
    filter_backends = (DjangoFilterBackend,)
    filterset_fields = ("scheduled_class", "session_date", "status")

    def get_queryset(self):
        qs = FaceLectureSession.objects.select_related(
            "scheduled_class",
            "scheduled_class__section",
            "scheduled_class__room",
            "scheduled_class__teacher",
            "scheduled_class__teacher__user",
            "scheduled_class__course",
            "scheduled_class__classroom_camera",
            "camera",
        ).prefetch_related(
            "presences",
            "presences__student",
            "presences__student__user",
        )
        user = self.request.user
        if getattr(user, "role", None) == Role.ADMIN or user.is_superuser:
            return qs.order_by("-started_at")
        prof = getattr(user, "teacher_profile", None)
        if prof:
            return qs.filter(scheduled_class__teacher=prof).order_by("-started_at")
        return qs.none()

    def list(self, request):
        qs = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(qs)
        rows = page if page is not None else qs
        ser = FaceLectureSessionSerializer(rows, many=True)
        if page is not None:
            return self.get_paginated_response(ser.data)
        return Response(ser.data)

    def retrieve(self, request, pk=None):
        obj = get_object_or_404(self.get_queryset(), pk=pk)
        return Response(FaceLectureSessionSerializer(obj).data)

    def create(self, request):
        ser = CreateFaceLectureSessionSerializer(
            data=request.data,
            context={"request": request},
        )
        ser.is_valid(raise_exception=True)
        session = ser.save()
        obj = self.get_queryset().get(pk=session.pk)
        return Response(
            FaceLectureSessionSerializer(obj).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"], url_path="backend-settings")
    def backend_settings(self, request):
        """Whether server-side camera ticks run during class without the browser."""
        slot_tz = (
            getattr(settings, "FACE_LECTURE_SLOT_TIMEZONE", "") or ""
        ).strip() or getattr(settings, "TIME_ZONE", "UTC")
        return Response(
            {
                "backend_camera_ticks": getattr(
                    settings,
                    "FACE_LECTURE_AUTOTICK",
                    True,
                ),
                "live_monitor_client_ticks": getattr(
                    settings,
                    "FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS",
                    False,
                ),
                "backend_tick_interval_seconds": getattr(
                    settings,
                    "FACE_LECTURE_AUTOTICK_INTERVAL",
                    4.0,
                ),
                "slot_timezone": slot_tz,
                "threshold_ratio_default": 0.65,
                "face_attendance_smart_clock": getattr(
                    settings,
                    "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK",
                    True,
                ),
                "face_attendance_anchor_on_first_tick": getattr(
                    settings,
                    "FACE_ATTENDANCE_ANCHOR_ON_FIRST_TICK",
                    True,
                ),
                "face_attendance_idle_gap_start_seconds": getattr(
                    settings,
                    "FACE_ATTENDANCE_IDLE_GAP_START_SECONDS",
                    12.0,
                ),
                "face_attendance_idle_gap_buffer_seconds": getattr(
                    settings,
                    "FACE_ATTENDANCE_IDLE_GAP_BUFFER_SECONDS",
                    3.0,
                ),
            },
        )

    @action(
        detail=True,
        methods=["post"],
        parser_classes=(MultiPartParser, FormParser),
    )
    def tick(self, request, pk=None):
        session = get_object_or_404(self.get_queryset(), pk=pk)
        if session.status != FaceLectureSession.Status.ACTIVE:
            return Response(
                {"detail": "Session is not active."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        upload = request.FILES.get("image")
        if not upload:
            return Response(
                {"detail": "Attach an image field named 'image'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            delta = float(request.POST.get("delta_seconds", "4"))
        except (TypeError, ValueError):
            delta = 4.0
        delta = max(0.5, min(delta, 120.0))
        raw = upload.read()
        manual_raw = request.POST.get("manual_credit_student_ids") or "[]"
        try:
            manual_parsed = json.loads(manual_raw)
        except json.JSONDecodeError:
            manual_parsed = []
        manual_ids = coerce_manual_credit_student_ids(manual_parsed)
        try:
            payload = apply_tick(
                session,
                raw,
                delta,
                manual_credit_student_ids=manual_ids,
            )
        except ImportError:
            return Response(
                {
                    "detail": (
                        "ML dependencies missing. Install: pip install -r requirements-ml.txt"
                    ),
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if payload.get("error"):
            return Response(payload, status=status.HTTP_400_BAD_REQUEST)
        return Response(payload)

    @action(detail=True, methods=["post"])
    def tick_camera(self, request, pk=None):
        """
        Grab one frame from the scheduled class's classroom camera (MJPEG / snapshot / RTSP)
        and run the same face attendance tick (no browser upload).
        """
        session = get_object_or_404(self.get_queryset(), pk=pk)
        if session.status != FaceLectureSession.Status.ACTIVE:
            return Response(
                {"detail": "Session is not active."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            delta = float(request.data.get("delta_seconds", 4))
        except (TypeError, ValueError):
            delta = 4.0
        delta = max(0.5, min(delta, 120.0))

        manual_ids = coerce_manual_credit_student_ids(
            request.data.get("manual_credit_student_ids", []),
        )
        payload, err_status, detail = tick_face_lecture_server_camera(
            session,
            delta,
            manual_credit_student_ids=manual_ids,
        )
        if err_status is not None:
            return Response({"detail": detail}, status=err_status)
        return Response(payload)

    @action(detail=True, methods=["post"])
    def tick_manual(self, request, pk=None):
        """
        Credit ``delta_seconds`` for teacher-tagged obscured students without grabbing a frame.

        Use while server autotick runs the main pipeline; browser sends visible unknown-slot tags.
        """
        session = get_object_or_404(self.get_queryset(), pk=pk)
        if session.status != FaceLectureSession.Status.ACTIVE:
            return Response(
                {"detail": "Session is not active."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            delta = float(request.data.get("delta_seconds", 4))
        except (TypeError, ValueError):
            delta = 4.0
        delta = max(0.5, min(delta, 120.0))
        raw_ids = request.data.get("student_ids", request.data.get("manual_credit_student_ids", []))
        payload = apply_manual_credit_seconds(session, delta, raw_ids)
        if payload.get("error"):
            return Response(payload, status=status.HTTP_400_BAD_REQUEST)
        return Response(payload)

    @action(detail=True, methods=["post"])
    def finalize(self, request, pk=None):
        session = get_object_or_404(self.get_queryset(), pk=pk)
        finalize_face_lecture_session(session)
        obj = self.get_queryset().get(pk=session.pk)
        return Response(FaceLectureSessionSerializer(obj).data)
