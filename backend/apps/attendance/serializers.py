from __future__ import annotations

from rest_framework import serializers

from apps.students.serializers import CourseSerializer, StudentSerializer

from .models import AttendanceRecord, AttendanceSession


class AttendanceSessionSerializer(serializers.ModelSerializer):
    course_detail = CourseSerializer(source="course", read_only=True)
    records_count = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceSession
        fields = (
            "id",
            "course",
            "course_detail",
            "date",
            "start_time",
            "end_time",
            "teacher",
            "location",
            "notes",
            "records_count",
            "created_at",
        )
        read_only_fields = ("id", "created_at", "course_detail", "records_count")

    def get_records_count(self, obj: AttendanceSession) -> int:
        return obj.records.count()


class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_detail = StudentSerializer(source="student", read_only=True)

    class Meta:
        model = AttendanceRecord
        fields = (
            "id",
            "session",
            "student",
            "student_detail",
            "status",
            "confidence",
            "detected_image",
            "marked_at",
            "marked_by",
        )
        read_only_fields = ("id", "marked_at", "student_detail")
