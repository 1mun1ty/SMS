from __future__ import annotations

import secrets

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from apps.accounts.serializers import UserSerializer

from .models import Course, Section, Student, generate_roll_number
from .section_utils import (
    assert_can_place_student_in_section,
    assign_student_to_section,
)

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
        fields = (
            "id",
            "code",
            "name",
            "catalog_department",
            "semester",
            "description",
            "teacher",
            "created_at",
        )
        read_only_fields = ("id", "created_at")


class SectionMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = Section
        fields = (
            "id",
            "department",
            "program",
            "batch_year",
            "season",
            "semester",
            "label",
        )


class StudentSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    courses = CourseSerializer(many=True, read_only=True)
    section = SectionMiniSerializer(read_only=True)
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
            "section",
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
    #: Omit or null = auto-assign by capacity; set to place in that section.
    section_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)

    def validate_roll_number(self, value: str) -> str:
        if value and Student.objects.filter(roll_number__iexact=value).exists():
            raise serializers.ValidationError(
                "This roll number is already taken."
            )
        return value

    def validate(self, attrs: dict) -> dict:
        if attrs.get("semester") is None:
            attrs["semester"] = 1
        sid = attrs.get("section_id")
        if sid is not None:
            dept = (attrs.get("department") or "").strip()
            prog = (attrs.get("program") or "").strip()
            batch = attrs.get("batch_year")
            season = attrs.get("season")
            sem = attrs.get("semester")
            try:
                sec = Section.objects.get(pk=sid)
            except Section.DoesNotExist:
                raise serializers.ValidationError(
                    {"section_id": "Invalid section."},
                )
            if (
                (sec.department or "").strip() != dept
                or (sec.program or "").strip() != prog
                or sec.batch_year != batch
                or sec.season != season
                or sec.semester != sem
            ):
                raise serializers.ValidationError(
                    {
                        "section_id": "Section does not match department, program, batch, season, and semester.",
                    },
                )
        return attrs

    @transaction.atomic
    def create(self, validated_data: dict) -> Student:
        section_id = validated_data.pop("section_id", None)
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

        # DB may have NOT NULL columns (e.g. advisor_hold) with no SQL DEFAULT; always send values.
        validated_data.pop("advisor_hold", None)
        validated_data.pop("fee_status", None)
        student = Student.objects.create(
            **validated_data,
            user=user,
            roll_number=roll_number,
            advisor_hold=False,
            fee_status="",
        )
        if section_id is not None:
            sec = Section.objects.get(pk=section_id)
            try:
                assert_can_place_student_in_section(student, sec)
            except ValueError as e:
                code = str(e)
                if code == "section_full":
                    msg = "That section is full."
                else:
                    msg = "Cannot assign to this section."
                raise serializers.ValidationError({"section_id": msg}) from e
            student.section = sec
            student.save(update_fields=["section"])
        else:
            assign_student_to_section(student)
        return student


class UpdateStudentSerializer(serializers.ModelSerializer):
    """
    Admin-only: edit an existing student. Roll number and email are
    never changed here — they're immutable once provisioned.
    """

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    #: Only processed when present on the request: null = auto-assign; id = that section.
    section_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)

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

    def validate(self, attrs: dict) -> dict:
        if "semester" in attrs and attrs.get("semester") is None:
            attrs["semester"] = 1
        return attrs

    @transaction.atomic
    def update(self, instance: Student, validated_data: dict) -> Student:
        validated_data.pop("section_id", None)
        wants_section_control = "section_id" in self.initial_data
        raw_section_id = (
            self.initial_data.get("section_id") if wants_section_control else None
        )

        user_fields = _pop_user_fields(validated_data)
        if user_fields:
            for k, v in user_fields.items():
                setattr(instance.user, k, v)
            instance.user.save(update_fields=list(user_fields.keys()))

        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()

        if wants_section_control:
            if raw_section_id is None:
                assign_student_to_section(instance)
            else:
                try:
                    sec = Section.objects.get(pk=int(raw_section_id))
                except (Section.DoesNotExist, TypeError, ValueError):
                    raise serializers.ValidationError(
                        {"section_id": "Invalid section."},
                    ) from None
                try:
                    assert_can_place_student_in_section(instance, sec)
                except ValueError as e:
                    code = str(e)
                    if code == "section_full":
                        msg = "That section is full."
                    elif code == "section_cohort_mismatch":
                        msg = (
                            "Section does not match this student's cohort "
                            "(department, program, batch, season, semester)."
                        )
                    else:
                        msg = "Cannot assign to this section."
                    raise serializers.ValidationError({"section_id": msg}) from e
                instance.section = sec
                instance.save(update_fields=["section"])
        else:
            assign_student_to_section(instance)
        return instance
