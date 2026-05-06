"""Helpers shared between views."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from django.contrib.auth import get_user_model

User = get_user_model()


@dataclass
class ResolvedIdentity:
    user: "User"
    kind: str  # "student" or "teacher"
    identifier: str  # roll_number or employee_id
    display_name: str
    department: str
    is_face_enrolled: bool


def resolve_identifier(identifier: str) -> Optional[ResolvedIdentity]:
    """
    Look up a user by roll_number (student) OR employee_id (teacher).
    Returns None if no match.
    """
    identifier = identifier.strip().upper()

    # Lazy imports to avoid circular references.
    from apps.students.models import Student
    from apps.teachers.models import Teacher

    student = (
        Student.objects.select_related("user")
        .filter(roll_number__iexact=identifier)
        .first()
    )
    if student is not None:
        return ResolvedIdentity(
            user=student.user,
            kind="student",
            identifier=student.roll_number,
            display_name=student.user.get_full_name() or student.user.email,
            department=student.department,
            is_face_enrolled=student.is_face_enrolled,
        )

    teacher = (
        Teacher.objects.select_related("user")
        .filter(employee_id__iexact=identifier)
        .first()
    )
    if teacher is not None:
        return ResolvedIdentity(
            user=teacher.user,
            kind="teacher",
            identifier=teacher.employee_id,
            display_name=teacher.user.get_full_name() or teacher.user.email,
            department=teacher.department,
            is_face_enrolled=teacher.is_face_enrolled,
        )

    return None
