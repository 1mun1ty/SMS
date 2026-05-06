from __future__ import annotations

from rest_framework import serializers


class VerifyIdentitySerializer(serializers.Serializer):
    """Check whether a roll number or employee ID exists and can register a face."""

    identifier = serializers.CharField(
        max_length=40,
        help_text="Student roll number OR teacher employee ID.",
    )


class RegisterFaceSerializer(serializers.Serializer):
    identifier = serializers.CharField(max_length=40)
    images = serializers.ListField(
        child=serializers.ImageField(),
        min_length=1,
        max_length=10,
    )


class FaceLoginSerializer(serializers.Serializer):
    image = serializers.ImageField()
