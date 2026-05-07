from __future__ import annotations

from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import Role
from .serializers import (
    EmailTokenObtainPairSerializer,
    RegisterSerializer,
    SetPortalPasswordSerializer,
    UserSerializer,
)

User = get_user_model()


class IsPortalStudentOrTeacher(permissions.BasePermission):
    def has_permission(self, request, view) -> bool:
        u = request.user
        return bool(u and u.is_authenticated and u.role in (Role.STUDENT, Role.TEACHER))


class RegisterView(generics.CreateAPIView):
    """Public endpoint to register a new user."""

    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    authentication_classes = ()
    permission_classes = (permissions.AllowAny,)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            UserSerializer(user).data,
            status=status.HTTP_201_CREATED,
        )


class EmailTokenObtainPairView(TokenObtainPairView):
    """JWT login using email + password."""

    authentication_classes = ()
    serializer_class = EmailTokenObtainPairSerializer


class MeView(generics.RetrieveUpdateAPIView):
    """Get or update the currently authenticated user."""

    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class PortalPasswordView(APIView):
    """
    Student/teacher: choose or update alternate password (email/username sign-in).
    First-time setup skips current password; changes require current password.
    """

    permission_classes = (permissions.IsAuthenticated, IsPortalStudentOrTeacher)

    def post(self, request):
        serializer = SetPortalPasswordSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        request.user.refresh_from_db()
        return Response({"user": UserSerializer(request.user).data})
