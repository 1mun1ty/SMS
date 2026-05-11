from __future__ import annotations

from datetime import datetime

from django.db.models import Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import Role
from apps.accounts.permissions import IsAdmin, IsAdminOrTeacher
from apps.attendance.models import FaceLectureSession
from apps.attendance.serializers import FaceLectureSessionSerializer
from apps.students.models import Section, Student

from .models import Room, ScheduledClass, StudentNotification
from .serializers import (
    RoomSerializer,
    ScheduledClassSerializer,
    SectionSerializer,
    StudentNotificationSerializer,
    StudentRosterSerializer,
)
from .services import notify_section_students


class RoomViewSet(viewsets.ModelViewSet):
    queryset = Room.objects.all()
    serializer_class = RoomSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = ("building",)
    search_fields = ("code", "name", "building")
    ordering_fields = ("code",)

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"):
            return [IsAuthenticated(), IsAdmin()]
        return super().get_permissions()


class SectionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Section.objects.all().order_by(
        "department",
        "program",
        "batch_year",
        "season",
        "semester",
        "label",
    )
    serializer_class = SectionSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = ("department", "program", "batch_year", "season", "semester")

    @action(detail=False, methods=["get"], url_path="filter-options")
    def filter_options(self, request):
        """
        Cascading dropdown values stored on Section rows (distinct per parent filters).
        Query params: department, program, batch_year, season (each optional).
        """
        department = (request.query_params.get("department") or "").strip()
        program = (request.query_params.get("program") or "").strip()
        season = (request.query_params.get("season") or "").strip()
        batch_raw = request.query_params.get("batch_year")
        batch_year: int | None = None
        if batch_raw not in (None, ""):
            try:
                batch_year = int(batch_raw)
            except ValueError:
                batch_year = None

        base = Section.objects.all()

        departments = list(
            base.order_by("department")
            .values_list("department", flat=True)
            .distinct(),
        )

        programs: list[str] = []
        if department:
            programs = list(
                base.filter(department=department)
                .order_by("program")
                .values_list("program", flat=True)
                .distinct(),
            )

        batch_years: list[int] = []
        if department and program:
            batch_years = list(
                base.filter(department=department, program=program)
                .order_by("-batch_year")
                .values_list("batch_year", flat=True)
                .distinct(),
            )

        seasons: list[str] = []
        if department and program and batch_year is not None:
            seasons = list(
                base.filter(
                    department=department,
                    program=program,
                    batch_year=batch_year,
                )
                .order_by("season")
                .values_list("season", flat=True)
                .distinct(),
            )

        semesters: list[int] = []
        if department and program and batch_year is not None and season:
            semesters = list(
                base.filter(
                    department=department,
                    program=program,
                    batch_year=batch_year,
                    season=season,
                )
                .order_by("semester")
                .values_list("semester", flat=True)
                .distinct(),
            )

        return Response(
            {
                "departments": departments,
                "programs": programs,
                "batch_years": batch_years,
                "seasons": seasons,
                "semesters": semesters,
            },
        )


class ScheduledClassViewSet(viewsets.ModelViewSet):
    queryset = ScheduledClass.objects.select_related(
        "section",
        "room",
        "teacher",
        "teacher__user",
        "course",
        "classroom_camera",
    )
    serializer_class = ScheduledClassSerializer
    permission_classes = (IsAuthenticated, IsAdminOrTeacher)

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if getattr(user, "role", None) == Role.ADMIN or user.is_superuser:
            return qs
        if getattr(user, "role", None) == Role.TEACHER:
            prof = getattr(user, "teacher_profile", None)
            if prof:
                return qs.filter(teacher=prof)
        return qs.none()

    def perform_create(self, serializer):
        user = self.request.user
        if getattr(user, "role", None) == Role.TEACHER:
            prof = getattr(user, "teacher_profile", None)
            if prof is None:
                raise ValidationError(
                    {"detail": "No teacher profile is linked to this account."},
                )
            instance = serializer.save(teacher=prof)
        else:
            teacher = serializer.validated_data.get("teacher")
            if teacher is None:
                raise ValidationError(
                    {"teacher_id": "Administrators must select a teacher."},
                )
            instance = serializer.save()
        notify_section_students(instance)

    @action(detail=True, methods=["get"])
    def roster(self, request, pk=None):
        scheduled = self.get_object()
        students = (
            Student.objects.filter(section=scheduled.section)
            .select_related("user")
            .order_by("roll_number")
        )
        return Response(StudentRosterSerializer(students, many=True).data)

    @action(detail=True, methods=["get"], url_path="student-tag-search")
    def student_tag_search(self, request, pk=None):
        """
        Teachers: search students by roll / name / email to tag unknown-face slots.
        Marks whether each hit belongs to this class section roster.
        """
        scheduled = self.get_object()
        q_raw = (request.query_params.get("q") or "").strip()
        if len(q_raw) < 2:
            return Response({"results": []})
        roster_section_id = scheduled.section_id
        hits = (
            Student.objects.select_related("user", "section")
            .filter(
                Q(roll_number__icontains=q_raw)
                | Q(user__first_name__icontains=q_raw)
                | Q(user__last_name__icontains=q_raw)
                | Q(user__email__icontains=q_raw),
            )
            .order_by("roll_number")[:25]
        )
        results = []
        for st in hits:
            sec = st.section
            photo_url = None
            if st.photo:
                try:
                    photo_url = request.build_absolute_uri(st.photo.url)
                except Exception:
                    photo_url = st.photo.url
            results.append(
                {
                    "id": st.id,
                    "roll_number": st.roll_number,
                    "first_name": st.user.first_name,
                    "last_name": st.user.last_name,
                    "email": st.user.email,
                    "photo": photo_url,
                    "section_label": str(sec) if sec else None,
                    "in_class_roster": st.section_id == roster_section_id,
                },
            )
        return Response({"results": results})

    @action(detail=True, methods=["get"], url_path="face-attendance")
    def face_attendance(self, request, pk=None):
        """Latest face-lecture session for this weekly class on a given calendar day."""
        scheduled = self.get_object()
        raw = request.query_params.get("session_date")
        if raw:
            try:
                session_date = datetime.strptime(raw.strip()[:10], "%Y-%m-%d").date()
            except ValueError as exc:
                raise ValidationError(
                    {"session_date": "Use YYYY-MM-DD."},
                ) from exc
        else:
            session_date = timezone.now().date()

        session = (
            FaceLectureSession.objects.select_related(
                "scheduled_class",
                "scheduled_class__section",
                "scheduled_class__room",
                "scheduled_class__teacher",
                "scheduled_class__teacher__user",
                "scheduled_class__course",
                "scheduled_class__classroom_camera",
                "camera",
            )
            .prefetch_related(
                "presences",
                "presences__student",
                "presences__student__user",
            )
            .filter(scheduled_class=scheduled, session_date=session_date)
            .order_by("-started_at")
            .first()
        )
        if session is None:
            return Response({"session": None})
        return Response({"session": FaceLectureSessionSerializer(session).data})


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = StudentNotificationSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        return StudentNotification.objects.filter(user=self.request.user)

    @action(detail=False, methods=["get"])
    def unread_count(self, request):
        n = self.get_queryset().filter(read_at__isnull=True).count()
        return Response({"count": n})

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        note = self.get_object()
        if note.read_at is None:
            note.read_at = timezone.now()
            note.save(update_fields=["read_at"])
        return Response(StudentNotificationSerializer(note).data)

    @action(detail=False, methods=["post"])
    def mark_all_read(self, request):
        self.get_queryset().filter(read_at__isnull=True).update(
            read_at=timezone.now(),
        )
        return Response({"ok": True})
