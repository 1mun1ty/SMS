from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models.functions import Trim
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import Role, normalize_login_email

User = get_user_model()


def _user_for_login_email(raw: str) -> User | None:
    """Resolve user when logging in with email (handles stray whitespace in DB)."""
    email = normalize_login_email(raw)
    if not email:
        return None
    user_obj = User.objects.filter(email__iexact=email).first()
    if user_obj is not None:
        return user_obj
    return (
        User.objects.annotate(_trimmed=Trim("email"))
        .filter(_trimmed__iexact=email)
        .first()
    )


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "phone",
            "avatar",
            "is_active",
            "date_joined",
            "portal_password_configured",
        )
        read_only_fields = ("id", "date_joined", "is_active", "portal_password_configured")


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    password_confirm = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = (
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "phone",
            "password",
            "password_confirm",
        )

    def validate(self, attrs: dict) -> dict:
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "Passwords do not match."}
            )
        if attrs.get("role") == Role.ADMIN:
            raise serializers.ValidationError(
                {"role": "Administrator accounts are not created through self-registration."}
            )
        return attrs

    def create(self, validated_data: dict) -> User:
        validated_data.pop("password_confirm")
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.portal_password_configured = True
        user.save()
        return user


class SetPortalPasswordSerializer(serializers.Serializer):
    """Student/teacher: set or change alternate email/username + password login."""

    current_password = serializers.CharField(
        write_only=True, required=False, allow_blank=True, default=""
    )
    new_password = serializers.CharField(write_only=True, min_length=8)
    new_password_confirm = serializers.CharField(write_only=True, min_length=8)

    def validate(self, attrs: dict) -> dict:
        user: User = self.context["request"].user
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "Passwords do not match."}
            )
        if user.portal_password_configured:
            cur = (attrs.get("current_password") or "").strip()
            if not cur:
                raise serializers.ValidationError(
                    {"current_password": "Enter your current password."}
                )
            if not user.check_password(cur):
                raise serializers.ValidationError(
                    {"current_password": "Current password is incorrect."}
                )
        return attrs

    def save(self) -> User:
        user: User = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.portal_password_configured = True
        user.save(update_fields=["password", "portal_password_configured"])
        return user


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    """
    JWT login: authenticate with **email** or **username** + password.

    The custom User model uses ``USERNAME_FIELD = "email"``, but students often
    type their display username on the login form—map that here before calling
    ``authenticate``.
    """

    username_field = User.EMAIL_FIELD

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.fields["username"] = serializers.CharField(
            write_only=True,
            required=False,
            allow_blank=True,
            default="",
        )
        email_field = self.fields[self.username_field]
        email_field.required = False
        email_field.allow_blank = True

    @classmethod
    def get_token(cls, user: User):  # type: ignore[override]
        token = super().get_token(user)
        token["role"] = user.role
        token["email"] = user.email
        return token

    def validate(self, attrs: dict) -> dict:
        email = normalize_login_email(attrs.get(self.username_field) or "")
        username = (attrs.pop("username", None) or "").strip()

        if email:
            user_obj = _user_for_login_email(email)
            attrs[self.username_field] = (
                user_obj.email if user_obj is not None else email
            )
        elif username:
            user_obj = User.objects.filter(username__iexact=username).first()
            if user_obj is None:
                raise AuthenticationFailed(
                    _("No active account found with the given credentials."),
                    code="no_active_account",
                )
            attrs[self.username_field] = user_obj.email
        else:
            raise AuthenticationFailed(
                _("No active account found with the given credentials."),
                code="no_active_account",
            )

        data = super().validate(attrs)
        user = self.user

        if user.is_superuser or user.role == Role.ADMIN:
            data["user"] = UserSerializer(user).data
            return data

        if user.role in (Role.STUDENT, Role.TEACHER):
            if not user.portal_password_configured:
                raise AuthenticationFailed(
                    _(
                        "Password sign-in is not enabled yet. Use Face login first, "
                        "open the portal, then add your password when prompted "
                        "(or from the sidebar)."
                    ),
                    code="portal_password_not_configured",
                )
            data["user"] = UserSerializer(user).data
            return data

        raise AuthenticationFailed(
            _("No active account found with the given credentials."),
            code="no_active_account",
        )
