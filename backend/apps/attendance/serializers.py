from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import Role
from apps.monitoring.models import Camera
from apps.scheduling.models import ScheduledClass
from apps.students.serializers import CourseSerializer, StudentSerializer

from .face_lecture import planned_duration_seconds, roster_students
from .models import (
    AttendanceRecord,
    AttendanceSession,
    FaceLecturePresence,
    FaceLectureSession,
)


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


class FaceLecturePresenceSerializer(serializers.ModelSerializer):
    roll_number = serializers.CharField(source="student.roll_number", read_only=True)
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = FaceLecturePresence
        fields = (
            "id",
            "student",
            "roll_number",
            "full_name",
            "recognized_seconds",
            "finalized_present",
            "finalized_ratio",
        )

    def get_full_name(self, obj: FaceLecturePresence) -> str:
        u = obj.student.user
        parts = f"{u.first_name} {u.last_name}".strip()
        return parts or u.email


class FaceLectureSessionSerializer(serializers.ModelSerializer):
    presences = FaceLecturePresenceSerializer(many=True, read_only=True)
    summary = serializers.SerializerMethodField()

    class Meta:
        model = FaceLectureSession
        fields = (
            "id",
            "scheduled_class",
            "camera",
            "session_date",
            "started_at",
            "ended_at",
            "status",
            "threshold_ratio",
            "planned_duration_seconds",
            "attendance_eligible_started_at",
            "last_attendance_tick_at",
            "idle_seconds_excluded",
            "presences",
            "summary",
        )

    def get_summary(self, obj: FaceLectureSession) -> dict:
        sc = obj.scheduled_class
        subj = sc.display_subject()
        cam = sc.classroom_camera
        return {
            "subject": subj,
            "section_label": sc.section.label,
            "room_code": sc.room.code,
            "weekday": sc.get_day_of_week_display(),
            "day_of_week": sc.day_of_week,
            "start_time": sc.start_time.strftime("%H:%M"),
            "end_time": sc.end_time.strftime("%H:%M"),
            "classroom_camera_name": cam.name if cam else "",
            "classroom_camera_source": cam.source_type if cam else "",
        }


class CreateFaceLectureSessionSerializer(serializers.Serializer):
    scheduled_class = serializers.PrimaryKeyRelatedField(
        queryset=ScheduledClass.objects.select_related(
            "section",
            "room",
            "teacher",
            "classroom_camera",
        ),
    )
    camera = serializers.PrimaryKeyRelatedField(
        queryset=Camera.objects.all(),
        required=False,
        allow_null=True,
    )
    session_date = serializers.DateField(required=False)
    threshold_ratio = serializers.FloatField(
        required=False,
        default=0.65,
        min_value=0.5,
        max_value=1.0,
    )

    def validate(self, attrs: dict) -> dict:
        request = self.context["request"]
        user = request.user
        sc: ScheduledClass = attrs["scheduled_class"]
        if getattr(user, "role", None) == Role.TEACHER:
            prof = getattr(user, "teacher_profile", None)
            if prof is None or sc.teacher_id != prof.id:
                raise serializers.ValidationError(
                    {
                        "scheduled_class": (
                            "You can only start face attendance for your own classes."
                        ),
                    },
                )
        return attrs

    def create(self, validated_data: dict) -> FaceLectureSession:
        from apps.attendance.face_lecture_daemon import now_for_face_slots

        sc = validated_data["scheduled_class"]
        session_date = validated_data.get("session_date") or now_for_face_slots().date()
        cam = validated_data.get("camera") or getattr(sc, "classroom_camera", None)

        if FaceLectureSession.objects.filter(
            scheduled_class=sc,
            session_date=session_date,
            status=FaceLectureSession.Status.ACTIVE,
        ).exists():
            raise serializers.ValidationError(
                {
                    "detail": (
                        "An active face attendance session already exists for this "
                        "class and date. Finalize or cancel it first."
                    ),
                },
            )

        planned = planned_duration_seconds(sc)
        session = FaceLectureSession.objects.create(
            scheduled_class=sc,
            camera=cam,
            session_date=session_date,
            threshold_ratio=validated_data.get("threshold_ratio", 0.65),
            planned_duration_seconds=planned,
        )
        for st in roster_students(sc):
            FaceLecturePresence.objects.get_or_create(
                session=session,
                student=st,
                defaults={"recognized_seconds": 0},
            )
        return session
