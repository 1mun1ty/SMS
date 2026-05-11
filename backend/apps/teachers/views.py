from __future__ import annotations

from django.db import transaction
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsAdmin, IsAdminOrTeacher
from apps.face_auth.models import FaceEmbedding

from .models import Teacher, TeachingAssignment
from .serializers import (
    CreateTeacherSerializer,
    TeacherSerializer,
    TeachingAssignmentBulkSerializer,
    TeachingAssignmentSerializer,
    UpdateTeacherSerializer,
)
from .services import notify_teacher_bulk_assignments, notify_teacher_new_assignment


class TeacherViewSet(viewsets.ModelViewSet):
    queryset = Teacher.objects.select_related("user")
    permission_classes = (IsAuthenticated,)
    search_fields = (
        "employee_id",
        "user__email",
        "user__first_name",
        "user__last_name",
    )
    filterset_fields = ("department", "designation")

    def get_serializer_class(self):  # type: ignore[override]
        if self.action == "create":
            return CreateTeacherSerializer
        if self.action in ("update", "partial_update"):
            return UpdateTeacherSerializer
        return TeacherSerializer

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy", "reset_face"):
            return [IsAuthenticated(), IsAdmin()]
        return super().get_permissions()

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        teacher = serializer.save()
        return Response(
            TeacherSerializer(teacher).data,
            status=status.HTTP_201_CREATED,
        )

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        teacher = serializer.save()
        return Response(TeacherSerializer(teacher).data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def reset_face(self, request, pk=None):
        teacher = self.get_object()
        deleted, _ = FaceEmbedding.objects.filter(user=teacher.user).delete()
        return Response(
            {"deleted": deleted, "detail": "Face enrollment cleared."},
            status=status.HTTP_200_OK,
        )


class TeachingAssignmentViewSet(viewsets.ModelViewSet):
    """
    Admin: assign teacher + course + section. Teachers: GET own rows (for schedule UI).
    """

    serializer_class = TeachingAssignmentSerializer
    permission_classes = (IsAuthenticated,)
    pagination_class = None
    filterset_fields = ("teacher", "course", "section")

    def get_queryset(self):
        qs = TeachingAssignment.objects.select_related(
            "teacher",
            "teacher__user",
            "course",
            "section",
        ).order_by("teacher__employee_id", "course__code", "section__label")
        user = self.request.user
        if getattr(user, "is_admin", False) or user.is_superuser:
            return qs
        if getattr(user, "is_teacher", False):
            prof = getattr(user, "teacher_profile", None)
            if prof:
                return qs.filter(teacher=prof)
        return TeachingAssignment.objects.none()

    def get_permissions(self):
        if self.action in ("create", "bulk", "update", "partial_update", "destroy"):
            return [IsAuthenticated(), IsAdmin()]
        return [IsAuthenticated(), IsAdminOrTeacher()]

    def perform_create(self, serializer):
        row = serializer.save()
        notify_teacher_new_assignment(row)

    @action(detail=False, methods=["post"], url_path="bulk")
    def bulk(self, request):
        """
        Create many (course, section) rows for one teacher in one save.

        Skips pairs that already exist. Sends one portal notification if anything new was created.
        """
        ser = TeachingAssignmentBulkSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        teacher = ser.validated_data["teacher"]
        pairs = ser.validated_data["pairs"]
        created_instances: list[TeachingAssignment] = []
        skipped = 0
        with transaction.atomic():
            for p in pairs:
                obj, was_created = TeachingAssignment.objects.get_or_create(
                    teacher=teacher,
                    course=p["course"],
                    section=p["section"],
                )
                if was_created:
                    created_instances.append(obj)
                else:
                    skipped += 1
        if created_instances:
            notify_teacher_bulk_assignments(created_instances)
        out = TeachingAssignmentSerializer(created_instances, many=True)
        st = (
            status.HTTP_201_CREATED
            if created_instances
            else status.HTTP_200_OK
        )
        return Response(
            {
                "created_count": len(created_instances),
                "skipped_existing": skipped,
                "created": out.data,
            },
            status=st,
        )
