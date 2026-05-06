from __future__ import annotations

import secrets

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from apps.accounts.serializers import UserSerializer

from .models import Teacher, generate_employee_id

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
