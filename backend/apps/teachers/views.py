from __future__ import annotations

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsAdmin
from apps.face_auth.models import FaceEmbedding

from .models import Teacher
from .serializers import (
    CreateTeacherSerializer,
    TeacherSerializer,
    UpdateTeacherSerializer,
)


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
