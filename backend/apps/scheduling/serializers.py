from __future__ import annotations

from rest_framework import serializers

from apps.monitoring.serializers import CameraSerializer
from apps.accounts.models import Role
from apps.students.models import Section, Student
from apps.students.section_utils import get_or_create_primary_section_for_cohort
from apps.students.serializers import CourseSerializer
from apps.teachers.models import Teacher, TeachingAssignment

from .models import Room, ScheduledClass, StudentNotification


def _times_overlap(a_start, a_end, b_start, b_end) -> bool:
    return a_start < b_end and b_start < a_end


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ("id", "code", "name", "building", "capacity")


class SectionSerializer(serializers.ModelSerializer):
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
            "max_students",
        )


class ScheduledClassSerializer(serializers.ModelSerializer):
    section_detail = SectionSerializer(source="section", read_only=True)
    room_detail = RoomSerializer(source="room", read_only=True)
    course_detail = CourseSerializer(source="course", read_only=True)
    classroom_camera_detail = CameraSerializer(
        source="classroom_camera",
        read_only=True,
    )
    section = serializers.PrimaryKeyRelatedField(
        queryset=Section.objects.all(),
        required=False,
        allow_null=True,
    )
    auto_pick_section = serializers.BooleanField(write_only=True, required=False, default=False)
    teacher_id = serializers.PrimaryKeyRelatedField(
        queryset=Teacher.objects.all(),
        source="teacher",
        write_only=True,
        required=False,
    )

    class Meta:
        model = ScheduledClass
        fields = (
            "id",
            "section",
            "auto_pick_section",
            "section_detail",
            "room",
            "room_detail",
            "classroom_camera",
            "classroom_camera_detail",
            "teacher",
            "teacher_id",
            "course",
            "course_detail",
            "title",
            "day_of_week",
            "start_time",
            "end_time",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "teacher",
            "created_at",
            "updated_at",
            "classroom_camera_detail",
        )

    def validate(self, attrs: dict) -> dict:
        auto = self.initial_data.get("auto_pick_section") is True
        attrs.pop("auto_pick_section", None)

        inst = self.instance
        start = attrs.get("start_time", getattr(inst, "start_time", None))
        end = attrs.get("end_time", getattr(inst, "end_time", None))
        if start and end and start >= end:
            raise serializers.ValidationError(
                {"end_time": "End time must be after start time."},
            )

        section = attrs.get("section", getattr(inst, "section", None))
        if section is None and auto and inst is None:
            raw = self.initial_data
            dept = (raw.get("department") or "").strip()
            prog = (raw.get("program") or "").strip()
            season = (raw.get("season") or "").strip()
            try:
                batch_year = int(raw.get("batch_year"))
                semester = int(raw.get("semester"))
            except (TypeError, ValueError):
                raise serializers.ValidationError(
                    {
                        "cohort": "Integer batch_year and semester are required with auto_pick_section.",
                    },
                )
            if not dept or not prog or not season:
                raise serializers.ValidationError(
                    {
                        "cohort": "department, program, and season are required with auto_pick_section.",
                    },
                )
            attrs["section"] = get_or_create_primary_section_for_cohort(
                dept,
                prog,
                batch_year,
                season,
                semester,
            )
            section = attrs["section"]
        elif section is None and inst is None:
            raise serializers.ValidationError(
                {
                    "section": (
                        "Select a section, or set auto_pick_section with department, "
                        "program, batch_year, season, and semester to create/use Section A."
                    ),
                },
            )
        room = attrs.get("room", getattr(inst, "room", None))
        dow = attrs.get("day_of_week", getattr(inst, "day_of_week", None))

        if section and room and dow is not None and start and end:
            qs = ScheduledClass.objects.filter(day_of_week=dow)
            pk = inst.pk if inst else None
            if pk:
                qs = qs.exclude(pk=pk)

            for other in qs.filter(room=room):
                if _times_overlap(start, end, other.start_time, other.end_time):
                    raise serializers.ValidationError(
                        {
                            "room": "Another class is already scheduled in this room at this time.",
                        },
                    )

            for other in qs.filter(section=section):
                if _times_overlap(start, end, other.start_time, other.end_time):
                    raise serializers.ValidationError(
                        {
                            "section": "This section already has another class at this time.",
                        },
                    )

        request = self.context.get("request")
        if request and request.user.is_authenticated:
            target_teacher = None
            if getattr(request.user, "role", None) == Role.TEACHER:
                target_teacher = getattr(request.user, "teacher_profile", None)
            elif attrs.get("teacher"):
                target_teacher = attrs["teacher"]
            elif inst is not None:
                target_teacher = inst.teacher

            if (
                target_teacher is not None
                and TeachingAssignment.objects.filter(teacher=target_teacher).exists()
            ):
                if auto:
                    raise serializers.ValidationError(
                        {
                            "section": (
                                "This teacher has admin-defined course/section assignments. "
                                "Pick an explicit section from those assignments (do not use "
                                "auto cohort / primary section)."
                            ),
                        },
                    )
                course = attrs.get("course", getattr(inst, "course", None))
                if course is None:
                    raise serializers.ValidationError(
                        {
                            "course": (
                                "Select a course from this teacher's assigned courses "
                                "(required when teaching assignments exist)."
                            ),
                        },
                    )
                if not TeachingAssignment.objects.filter(
                    teacher=target_teacher,
                    course=course,
                    section=section,
                ).exists():
                    raise serializers.ValidationError(
                        {
                            "non_field_errors": [
                                "Course and section must match a row in Admin → "
                                "Courses & sections for this teacher.",
                            ],
                        },
                    )

        return attrs


class StudentNotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentNotification
        fields = (
            "id",
            "title",
            "body",
            "link",
            "scheduled_class",
            "read_at",
            "created_at",
        )
        read_only_fields = fields


class StudentRosterSerializer(serializers.ModelSerializer):
    """Minimal student row for scheduled class roster."""

    roll_number = serializers.CharField(read_only=True)
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = Student
        fields = ("id", "roll_number", "first_name", "last_name", "email")
