from __future__ import annotations

import secrets

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from apps.accounts.serializers import UserSerializer

from .models import Course, Student, generate_roll_number

User = get_user_model()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _pop_user_fields(validated_data: dict) -> dict:
    """Pop User-owned fields out of a payload meant for Student."""
    return {
        k: validated_data.pop(k)
        for k in ("first_name", "last_name", "phone")
        if k in validated_data
    }


class CourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Course
        fields = ("id", "code", "name", "description", "teacher", "created_at")
        read_only_fields = ("id", "created_at")


class StudentSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    courses = CourseSerializer(many=True, read_only=True)
    is_face_enrolled = serializers.BooleanField(read_only=True)

    class Meta:
        model = Student
        fields = (
            "id",
            "user",
            "roll_number",
            "department",
            "program",
            "batch_year",
            "season",
            "semester",
            "address",
            "date_of_birth",
            "guardian_name",
            "guardian_phone",
            "courses",
            "photo",
            "is_face_enrolled",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at", "is_face_enrolled")


class CreateStudentSerializer(serializers.Serializer):
    """
    Admin-only: create a Student along with its underlying User.

    If `roll_number` is omitted we auto-generate one from
    `season`, `batch_year`, `program`. The user's email is always
    derived from the final roll number (e.g. fa25-bse-001@sms.local).
    """

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)

    roll_number = serializers.CharField(
        max_length=40, required=False, allow_blank=True
    )
    program = serializers.CharField(max_length=20)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True)
    batch_year = serializers.IntegerField(min_value=2000, max_value=2100)
    season = serializers.ChoiceField(
        choices=Student.Season.choices, default=Student.Season.FALL
    )
    semester = serializers.IntegerField(
        required=False, min_value=1, max_value=12, allow_null=True
    )

    address = serializers.CharField(required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    guardian_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True
    )
    guardian_phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True
    )

    def validate_roll_number(self, value: str) -> str:
        if value and Student.objects.filter(roll_number__iexact=value).exists():
            raise serializers.ValidationError(
                "This roll number is already taken."
            )
        return value

    @transaction.atomic
    def create(self, validated_data: dict) -> Student:
        roll_number = validated_data.pop("roll_number", "").strip()
        if not roll_number:
            roll_number = generate_roll_number(
                season=validated_data["season"],
                batch_year=validated_data["batch_year"],
                program=validated_data["program"],
            )
        roll_number = roll_number.upper()

        user_fields = _pop_user_fields(validated_data)

        # Auto-generate email from the roll number so the admin never has
        # to type one. Students never sign in via email/password anyway —
        # they use face login.
        email = f"{roll_number.lower()}@sms.local"

        user = User(
            username=roll_number,
            email=email,
            role="student",
            **user_fields,
        )
        user.set_password(secrets.token_urlsafe(24))
        user.save()

        student = Student.objects.create(
            user=user,
            roll_number=roll_number,
            **validated_data,
        )
        return student


class UpdateStudentSerializer(serializers.ModelSerializer):
    """
    Admin-only: edit an existing student. Roll number and email are
    never changed here — they're immutable once provisioned.
    """

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)

    class Meta:
        model = Student
        fields = (
            "first_name",
            "last_name",
            "phone",
            "department",
            "program",
            "batch_year",
            "season",
            "semester",
            "address",
            "date_of_birth",
            "guardian_name",
            "guardian_phone",
        )

    @transaction.atomic
    def update(self, instance: Student, validated_data: dict) -> Student:
        user_fields = _pop_user_fields(validated_data)
        if user_fields:
            for k, v in user_fields.items():
                setattr(instance.user, k, v)
            instance.user.save(update_fields=list(user_fields.keys()))

        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()
        return instance
