"""Custom user model with role-based access."""

from __future__ import annotations

import re
import unicodedata

from django.contrib.auth.models import AbstractUser
from django.db import models


def normalize_login_email(value: str) -> str:
    """Strip edges, remove zero-width chars, NFC-normalize (avoids ‘same-looking’ mismatch)."""
    if not value:
        return ""
    e = value.strip()
    e = re.sub(r"[\u200b-\u200d\ufeff]", "", e)
    return unicodedata.normalize("NFC", e)


class Role(models.TextChoices):
    ADMIN = "admin", "Admin"
    TEACHER = "teacher", "Teacher"
    STUDENT = "student", "Student"


class User(AbstractUser):
    """Application user. Email is used as the unique identifier for login."""

    email = models.EmailField(unique=True)
    role = models.CharField(
        max_length=16,
        choices=Role.choices,
        default=Role.STUDENT,
    )
    phone = models.CharField(max_length=20, blank=True)
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    #: Student/teacher has chosen their own alternate password via portal (vs admin-generated secret).
    portal_password_configured = models.BooleanField(default=False)
    #: Optional TOTP MFA (columns may exist on DB from earlier experiments).
    mfa_enabled = models.BooleanField(default=False)
    mfa_totp_secret = models.CharField(max_length=64, blank=True, default="")
    mfa_pending_secret = models.CharField(max_length=64, blank=True, default="")

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    class Meta:
        ordering = ("-created_at",)

    def save(self, *args, **kwargs) -> None:
        if self.email:
            self.email = normalize_login_email(self.email)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.email} ({self.role})"

    @property
    def is_admin(self) -> bool:
        return self.role == Role.ADMIN or self.is_superuser

    @property
    def is_teacher(self) -> bool:
        return self.role == Role.TEACHER

    @property
    def is_student(self) -> bool:
        return self.role == Role.STUDENT
