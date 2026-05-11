from __future__ import annotations

import secrets

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers
from rest_framework.validators import UniqueTogetherValidator

from apps.accounts.serializers import UserSerializer
from apps.students.models import Course, Section

from .models import Teacher, TeachingAssignment, generate_employee_id

User = get_user_model()


class TeacherSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    is_face_enrolled = serializers.BooleanField(read_only=True)

    class Meta:
        model = Teacher
        fields = (
            "id",
            "user",
            "employee_id",
            "department",
            "designation",
            "qualification",
            "specialization",
            "join_date",
            "address",
            "date_of_birth",
            "photo",
            "is_face_enrolled",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at", "is_face_enrolled")


class CreateTeacherSerializer(serializers.Serializer):
    """
    Admin-only: create a Teacher and its User in one go. Email is
    auto-generated from the employee ID (e.g. fac-cs-0001@sms.local).
    """

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)

    employee_id = serializers.CharField(
        max_length=40, required=False, allow_blank=True
    )
    department = serializers.CharField(max_length=100)
    designation = serializers.ChoiceField(
        choices=Teacher.Designation.choices,
        default=Teacher.Designation.LECTURER,
    )
    qualification = serializers.CharField(
        max_length=150, required=False, allow_blank=True
    )
    specialization = serializers.CharField(
        max_length=200, required=False, allow_blank=True
    )
    join_date = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)

    def validate_employee_id(self, value: str) -> str:
        if value and Teacher.objects.filter(employee_id__iexact=value).exists():
            raise serializers.ValidationError(
                "This employee ID is already taken."
            )
        return value

    @transaction.atomic
    def create(self, validated_data: dict) -> Teacher:
        employee_id = validated_data.pop("employee_id", "").strip()
        if not employee_id:
            employee_id = generate_employee_id(validated_data["department"])
        employee_id = employee_id.upper()

        first_name = validated_data.pop("first_name")
        last_name = validated_data.pop("last_name")
        phone = validated_data.pop("phone", "")

        email = f"{employee_id.lower()}@sms.local"

        user = User(
            username=employee_id,
            email=email,
            first_name=first_name,
            last_name=last_name,
            phone=phone,
            role="teacher",
        )
        user.set_password(secrets.token_urlsafe(24))
        user.save()

        teacher = Teacher.objects.create(
            user=user,
            employee_id=employee_id,
            **validated_data,
        )
        return teacher


class UpdateTeacherSerializer(serializers.ModelSerializer):
    """Admin-only: edit an existing teacher. Employee ID and email are immutable."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)

    class Meta:
        model = Teacher
        fields = (
            "first_name",
            "last_name",
            "phone",
            "department",
            "designation",
            "qualification",
            "specialization",
            "join_date",
            "address",
            "date_of_birth",
        )

    @transaction.atomic
    def update(self, instance: Teacher, validated_data: dict) -> Teacher:
        user_fields = {
            k: validated_data.pop(k)
            for k in ("first_name", "last_name", "phone")
            if k in validated_data
        }
        if user_fields:
            for k, v in user_fields.items():
                setattr(instance.user, k, v)
            instance.user.save(update_fields=list(user_fields.keys()))

        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()
        return instance


class TeachingAssignmentSerializer(serializers.ModelSerializer):
    """Admin CRUD + teacher read: who teaches which course to which section."""

    class Meta:
        model = TeachingAssignment
        fields = ("id", "teacher", "course", "section", "created_at")
        read_only_fields = ("id", "created_at")
        validators = [
            UniqueTogetherValidator(
                queryset=TeachingAssignment.objects.all(),
                fields=("teacher", "course", "section"),
            ),
        ]

    def to_representation(self, instance: TeachingAssignment) -> dict:
        """Nested shapes for portal UIs (course/section pickers, admin table)."""
        t = instance.teacher
        u = t.user
        c = instance.course
        sec = instance.section
        return {
            "id": instance.pk,
            "created_at": instance.created_at,
            "teacher": {
                "id": t.pk,
                "employee_id": t.employee_id,
                "user": {
                    "id": u.pk,
                    "first_name": u.first_name,
                    "last_name": u.last_name,
                    "email": u.email,
                },
            },
            "course": {
                "id": c.pk,
                "code": c.code,
                "name": c.name,
            },
            "section": {
                "id": sec.pk,
                "department": sec.department,
                "program": sec.program,
                "batch_year": sec.batch_year,
                "season": sec.season,
                "semester": sec.semester,
                "label": sec.label,
                "max_students": sec.max_students,
            },
        }


class _AssignmentPairSerializer(serializers.Serializer):
    course = serializers.PrimaryKeyRelatedField(queryset=Course.objects.all())
    section = serializers.PrimaryKeyRelatedField(queryset=Section.objects.all())


class TeachingAssignmentBulkSerializer(serializers.Serializer):
    """Admin: assign one teacher to many (course, section) pairs in one request."""

    teacher = serializers.PrimaryKeyRelatedField(queryset=Teacher.objects.all())
    pairs = _AssignmentPairSerializer(many=True)

    def validate_pairs(self, value: list[dict]) -> list[dict]:
        if not value:
            raise serializers.ValidationError("Add at least one course and section pair.")
        if len(value) > 64:
            raise serializers.ValidationError("At most 64 pairs per save.")
        seen: set[tuple[int, int]] = set()
        deduped: list[dict] = []
        for item in value:
            c = item["course"]
            s = item["section"]
            key = (c.pk, s.pk)
            if key in seen:
                continue
            seen.add(key)
            deduped.append(item)
        if not deduped:
            raise serializers.ValidationError("Duplicate pairs were removed; nothing left to save.")
        return deduped
