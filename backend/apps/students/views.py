from __future__ import annotations

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import Role
from apps.accounts.permissions import IsAdminOrTeacher
from apps.face_auth.models import FaceEmbedding

from .models import Course, Student
from .serializers import (
    CourseSerializer,
    CreateStudentSerializer,
    StudentSerializer,
    UpdateStudentSerializer,
)


class CourseViewSet(viewsets.ModelViewSet):
    queryset = Course.objects.all()
    serializer_class = CourseSerializer
    permission_classes = (IsAuthenticated,)
    search_fields = ("code", "name")
    filterset_fields = ("teacher", "semester")


class StudentViewSet(viewsets.ModelViewSet):
    queryset = Student.objects.select_related("user", "section").prefetch_related(
        "courses",
    )
    permission_classes = (IsAuthenticated,)
    search_fields = (
        "roll_number",
        "user__email",
        "user__first_name",
        "user__last_name",
    )
    filterset_fields = (
        "department",
        "program",
        "batch_year",
        "season",
        "semester",
        "user",
    )

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if getattr(user, "role", None) == Role.STUDENT:
            return qs.filter(user=user)
        return qs

    def get_serializer_class(self):  # type: ignore[override]
        if self.action == "create":
            return CreateStudentSerializer
        if self.action in ("update", "partial_update"):
            return UpdateStudentSerializer
        return StudentSerializer

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy", "reset_face"):
            return [IsAuthenticated(), IsAdminOrTeacher()]
        return super().get_permissions()

    @action(detail=False, methods=["get"], url_path="me")
    def me(self, request):
        """
        Current user's student profile (portal «My attendance»).

        Requires ``User.student_profile`` (Student.user OneToOne). Listing with
        ``?user=`` does not filter unless ``user`` is in ``filterset_fields`` —
        use this endpoint instead of guessing list pagination.
        """
        if getattr(request.user, "role", None) != Role.STUDENT:
            return Response(
                {"detail": "Only student accounts can load this profile."},
                status=status.HTTP_403_FORBIDDEN,
            )
        student = getattr(request.user, "student_profile", None)
        if student is None:
            return Response(
                {
                    "detail": (
                        "No student profile is linked to this login. "
                        "Ask an administrator to create or attach a Student record "
                        "for your user in Admin → Students (each student needs one "
                        "account linked via the User field)."
                    ),
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        student = (
            Student.objects.select_related("user", "section")
            .prefetch_related("courses")
            .get(pk=student.pk)
        )
        return Response(StudentSerializer(student).data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        student = serializer.save()
        return Response(
            StudentSerializer(student).data,
            status=status.HTTP_201_CREATED,
        )

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        student = serializer.save()
        return Response(StudentSerializer(student).data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        user = instance.user
        # Deleting the User cascades to Student + FaceEmbedding.
        user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsAuthenticated, IsAdminOrTeacher],
    )
    def reset_face(self, request, pk=None):
        """Admin action: wipe all face embeddings for this student so they can re-enroll."""
        student = self.get_object()
        deleted, _ = FaceEmbedding.objects.filter(user=student.user).delete()
        return Response(
            {"deleted": deleted, "detail": "Face enrollment cleared."},
            status=status.HTTP_200_OK,
        )
