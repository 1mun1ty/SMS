from __future__ import annotations

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsAdmin, IsAdminOrTeacher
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
    filterset_fields = ("teacher",)


class StudentViewSet(viewsets.ModelViewSet):
    queryset = Student.objects.select_related("user").prefetch_related("courses")
    permission_classes = (IsAuthenticated,)
    search_fields = (
        "roll_number",
        "user__email",
        "user__first_name",
        "user__last_name",
    )
    filterset_fields = ("department", "program", "batch_year", "season", "semester")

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

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated, IsAdmin])
    def reset_face(self, request, pk=None):
        """Admin action: wipe all face embeddings for this student so they can re-enroll."""
        student = self.get_object()
        deleted, _ = FaceEmbedding.objects.filter(user=student.user).delete()
        return Response(
            {"deleted": deleted, "detail": "Face enrollment cleared."},
            status=status.HTTP_200_OK,
        )
