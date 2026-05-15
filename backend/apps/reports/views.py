from __future__ import annotations

import time
from collections import defaultdict
from datetime import timedelta
from typing import Any

from django.db.models import Count, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.accounts.permissions import IsAdmin
from apps.attendance.models import (
    AttendanceRecord,
    AttendanceSession,
    AttendanceStatus,
    FaceLecturePresence,
    FaceLectureSession,
)
from apps.monitoring.models import (
    Camera,
    Detection,
    MonitoringSession,
    SessionType,
    UnknownIncident,
)
from apps.scheduling.models import ScheduledClass
from apps.students.models import Course, Section, Student
from apps.teachers.models import Teacher, TeachingAssignment


def build_dashboard_stats() -> dict[str, Any]:
    """Counters shared by the staff dashboard and the admin overview."""
    return {
        "students": Student.objects.count(),
        "monitoring_sessions": MonitoringSession.objects.count(),
        "detections": Detection.objects.count(),
        "attendance_records": AttendanceRecord.objects.count(),
        "attendance_breakdown": {
            "present": AttendanceRecord.objects.filter(
                status=AttendanceStatus.PRESENT
            ).count(),
            "absent": AttendanceRecord.objects.filter(
                status=AttendanceStatus.ABSENT
            ).count(),
            "late": AttendanceRecord.objects.filter(
                status=AttendanceStatus.LATE
            ).count(),
        },
    }


def _dashboard_camera_row_status(cam: Camera) -> str:
    from apps.monitoring.capture import capture_manager, server_transport_for_camera
    from apps.monitoring.streaming import stream_manager
    from apps.monitoring.worker import registry as detection_registry

    if not cam.is_active:
        return "idle"

    if cam.needs_transcode:
        try:
            st = stream_manager.status(cam)
            if st.get("status") == "error":
                return "error"
        except Exception:
            return "error"

    transport = server_transport_for_camera(cam)
    if transport is None:
        return "idle"

    cached = detection_registry.latest_for(cam.id)
    now = time.time()
    stale_sec = 15.0

    if cached is not None:
        payload = cached.payload or {}
        err = payload.get("error")
        bodies = payload.get("bodies") or []
        faces = payload.get("faces") or []
        if err and not bodies and not faces:
            return "error"
        age = now - cached.timestamp
        if age <= stale_sec:
            return "live"

    if capture_manager.last_error(cam.id):
        return "error"
    return "idle"


def _attendance_today_breakdown() -> dict[str, int]:
    today = timezone.localdate()

    manual = AttendanceRecord.objects.filter(marked_at__date=today)
    present_m = manual.filter(status=AttendanceStatus.PRESENT).count()
    late_m = manual.filter(status=AttendanceStatus.LATE).count()
    absent_m = manual.filter(status=AttendanceStatus.ABSENT).count()

    face_qs = FaceLecturePresence.objects.filter(
        session__session_date=today,
        session__status=FaceLectureSession.Status.FINALIZED,
        finalized_present__isnull=False,
    )
    present_f = face_qs.filter(finalized_present=True).count()
    absent_f = face_qs.filter(finalized_present=False).count()

    present = present_m + present_f
    absent = absent_m + absent_f
    late = late_m
    total = present + absent + late
    return {
        "present": present,
        "late": late,
        "absent": absent,
        "total": total,
    }


def _user_initials(user) -> str:
    a = (user.first_name or "")[:1]
    b = (user.last_name or "")[:1]
    s = (a + b).upper()
    return s or "?"


def _build_recent_activity(limit: int = 14) -> list[dict[str, Any]]:
    rows: list[tuple[Any, str, str, str, str]] = []

    for r in AttendanceRecord.objects.select_related("student__user", "session").order_by(
        "-marked_at",
    )[:10]:
        u = r.student.user
        label = r.get_status_display()
        rows.append(
            (
                r.marked_at,
                "attendance",
                f"Attendance · {label} · {r.student.roll_number}",
                _user_initials(u),
                "violet",
            )
        )

    for inc in UnknownIncident.objects.select_related("camera").order_by("-created_at")[:6]:
        cam = inc.camera.name if inc.camera else "Unknown camera"
        rows.append(
            (
                inc.created_at,
                "unknown",
                f"Unknown incident · {cam} ({inc.faces_count} face(s))",
                "!",
                "red",
            )
        )

    for fs in (
        FaceLectureSession.objects.filter(status=FaceLectureSession.Status.FINALIZED)
            .select_related("scheduled_class__course")
            .order_by("-ended_at", "-started_at")[:6]
    ):
        ended = fs.ended_at or fs.started_at
        subj = ""
        if fs.scheduled_class_id and getattr(fs.scheduled_class, "course", None):
            subj = fs.scheduled_class.course.code
        elif fs.scheduled_class_id:
            subj = f"Class #{fs.scheduled_class_id}"
        else:
            subj = "Face lecture"
        rows.append(
            (
                ended,
                "face",
                f"Face lecture finalized · {subj}",
                "AI",
                "emerald",
            )
        )

    for stu in Student.objects.select_related("user").order_by("-created_at")[:5]:
        rows.append(
            (
                stu.created_at,
                "enrollment",
                f"Student enrolled · {stu.user.get_full_name() or stu.user.username}",
                _user_initials(stu.user),
                "sky",
            )
        )

    recent_cutoff = timezone.now() - timedelta(days=14)
    for sess in (
        MonitoringSession.objects.filter(
            session_type=SessionType.LIVE,
            camera__isnull=False,
            started_at__gte=recent_cutoff,
        )
            .select_related("camera", "started_by")
            .order_by("-started_at")[:6]
    ):
        if sess.started_by:
            who = (
                sess.started_by.get_full_name()
                or sess.started_by.username
                or "Staff"
            )
        else:
            who = "Staff"
        camn = sess.camera.name if sess.camera else "Camera"
        rows.append(
            (
                sess.started_at,
                "session",
                f"Live monitoring · {camn} · {who}",
                "LV",
                "amber",
            )
        )

    rows.sort(key=lambda t: t[0] or timezone.now(), reverse=True)
    out: list[dict[str, Any]] = []
    for at, kind, text, initials, color_key in rows[:limit]:
        out.append(
            {
                "at": (at or timezone.now()).isoformat(),
                "kind": kind,
                "text": text,
                "initials": initials,
                "color_key": color_key,
            }
        )
    return out


class DashboardStatsView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        return Response(build_dashboard_stats())


class AdminOverviewView(APIView):
    permission_classes = (IsAuthenticated, IsAdmin)

    def get(self, request):
        payload: dict[str, Any] = build_dashboard_stats()
        cameras = [
            {
                "id": c.id,
                "name": c.name,
                "location": c.location or "—",
                "status": _dashboard_camera_row_status(c),
            }
            for c in Camera.objects.all().order_by("name")
        ]
        payload["cameras"] = cameras
        payload["attendance_today"] = _attendance_today_breakdown()
        payload["recent_activity"] = _build_recent_activity()
        payload["unknown_incidents"] = UnknownIncident.objects.count()
        return Response(payload)


class StudentAttendanceReportView(APIView):
    """Attendance summary for a single student, broken down by subject/section."""

    permission_classes = (IsAuthenticated,)

    def get(self, request, student_id: int):
        user = request.user
        role = getattr(user, "role", None)
        if role == Role.STUDENT:
            prof = getattr(user, "student_profile", None)
            if prof is None or prof.pk != student_id:
                raise PermissionDenied("You may only view your own attendance summary.")
        elif role not in (Role.ADMIN, Role.TEACHER) and not user.is_superuser:
            raise PermissionDenied("Not allowed to view this report.")

        # ── 1. Manual attendance records grouped by course+section ──────────────
        manual_qs = (
            AttendanceRecord.objects.filter(student_id=student_id)
            .select_related(
                "session",
                "session__course",
                "session__section",
                "session__teacher",
                "session__teacher__user",
            )
        )

        # bucket key → (course_name, section_label, teacher_name)
        manual_meta: dict[tuple, dict[str, str]] = {}
        # bucket key → {present, absent, late, total}
        manual_counts: dict[tuple, dict[str, int]] = defaultdict(
            lambda: {"present": 0, "absent": 0, "late": 0, "total": 0}
        )

        for rec in manual_qs.iterator(chunk_size=500):
            sess = rec.session
            course = getattr(sess, "course", None)
            section = getattr(sess, "section", None)
            teacher = getattr(sess, "teacher", None)

            course_name = (
                f"{course.code} – {course.name}" if course else "Manual session"
            )
            section_label = section.label if section else "—"
            teacher_name = ""
            if teacher and hasattr(teacher, "user"):
                teacher_name = teacher.user.get_full_name() or teacher.user.username

            key = (course_name, section_label)
            manual_meta[key] = {
                "subject": course_name,
                "section_label": section_label,
                "teacher_name": teacher_name,
            }

            bucket = manual_counts[key]
            bucket["total"] += 1
            if rec.status == AttendanceStatus.PRESENT:
                bucket["present"] += 1
            elif rec.status == AttendanceStatus.ABSENT:
                bucket["absent"] += 1
            elif rec.status == AttendanceStatus.LATE:
                bucket["late"] += 1

        # ── 2. Face-lecture presences grouped by course+section ─────────────────
        face_qs = (
            FaceLecturePresence.objects.filter(
                student_id=student_id,
                session__status=FaceLectureSession.Status.FINALIZED,
                finalized_present__isnull=False,
            )
            .select_related(
                "session",
                "session__scheduled_class",
                "session__scheduled_class__course",
                "session__scheduled_class__section",
                "session__scheduled_class__teacher",
                "session__scheduled_class__teacher__user",
            )
        )

        face_meta: dict[tuple, dict[str, str]] = {}
        face_counts: dict[tuple, dict[str, int]] = defaultdict(
            lambda: {"present": 0, "absent": 0, "late": 0, "total": 0}
        )

        for presence in face_qs.iterator(chunk_size=500):
            sc = getattr(presence.session, "scheduled_class", None)
            course = getattr(sc, "course", None) if sc else None
            section = getattr(sc, "section", None) if sc else None
            teacher_obj = getattr(sc, "teacher", None) if sc else None

            course_name = (
                f"{course.code} – {course.name}" if course else "Face lecture"
            )
            section_label = section.label if section else "—"
            teacher_name = ""
            if teacher_obj and hasattr(teacher_obj, "user"):
                teacher_name = (
                    teacher_obj.user.get_full_name() or teacher_obj.user.username
                )

            key = (course_name, section_label)
            face_meta[key] = {
                "subject": course_name,
                "section_label": section_label,
                "teacher_name": teacher_name,
            }

            bucket = face_counts[key]
            bucket["total"] += 1
            if presence.finalized_present:
                bucket["present"] += 1
            else:
                bucket["absent"] += 1

        # ── 3. Merge manual + face into per-subject rows ─────────────────────────
        all_keys = set(manual_counts.keys()) | set(face_counts.keys())
        by_subject: list[dict[str, Any]] = []

        for key in sorted(all_keys):
            m = manual_counts.get(key, {"present": 0, "absent": 0, "late": 0, "total": 0})
            f = face_counts.get(key, {"present": 0, "absent": 0, "late": 0, "total": 0})
            meta = manual_meta.get(key) or face_meta.get(key, {})

            present = m["present"] + f["present"]
            absent = m["absent"] + f["absent"]
            late = m["late"]
            total = m["total"] + f["total"]

            # Late counts as attended for percentage
            attended = present + late
            percentage = round((attended / total * 100), 2) if total else 0.0

            by_subject.append(
                {
                    "subject": meta.get("subject", key[0]),
                    "section_label": meta.get("section_label", key[1]),
                    "teacher_name": meta.get("teacher_name", ""),
                    "total": total,
                    "present": present,
                    "absent": absent,
                    "late": late,
                    "percentage": percentage,
                }
            )

        # ── 4. Overall totals ────────────────────────────────────────────────────
        grand_present = sum(r["present"] for r in by_subject)
        grand_absent = sum(r["absent"] for r in by_subject)
        grand_late = sum(r["late"] for r in by_subject)
        grand_total = sum(r["total"] for r in by_subject)
        grand_attended = grand_present + grand_late
        grand_pct = round((grand_attended / grand_total * 100), 2) if grand_total else 0.0

        # ── 5. Sources breakdown (kept for compatibility) ────────────────────────
        manual_total = sum(v["total"] for v in manual_counts.values())
        manual_present = sum(v["present"] for v in manual_counts.values())
        manual_absent = sum(v["absent"] for v in manual_counts.values())
        manual_late = sum(v["late"] for v in manual_counts.values())

        face_total = sum(v["total"] for v in face_counts.values())
        face_present = sum(v["present"] for v in face_counts.values())
        face_absent = sum(v["absent"] for v in face_counts.values())

        return Response(
            {
                "student_id": student_id,
                "totals": {
                    "total": grand_total,
                    "present": grand_present,
                    "absent": grand_absent,
                    "late": grand_late,
                },
                "attendance_percentage": grand_pct,
                "by_subject": by_subject,
                "sources": {
                    "manual_sessions": {
                        "total": manual_total,
                        "present": manual_present,
                        "absent": manual_absent,
                        "late": manual_late,
                    },
                    "face_lectures_finalized": {
                        "total": face_total,
                        "present": face_present,
                        "absent": face_absent,
                    },
                },
            }
        )


def _parse_date_range(request) -> tuple[Any, Any]:
    df = (request.query_params.get("date_from") or "").strip()
    dt = (request.query_params.get("date_to") or "").strip()
    return parse_date(df) if df else None, parse_date(dt) if dt else None


def _parse_id_param(request, key: str) -> int | None:
    raw = (request.query_params.get(key) or "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


class TeacherAttendanceAnalyticsView(APIView):
    """
    Analytics for **one** teacher only (the signed-in teacher, or ``?teacher_id=`` for staff).
    """

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user = request.user
        role = getattr(user, "role", None)
        prof: Teacher | None = None
        if role == Role.TEACHER:
            prof = getattr(user, "teacher_profile", None)
            if prof is None:
                raise PermissionDenied("Teacher profile required.")
        elif role == Role.ADMIN or user.is_superuser:
            tid = request.query_params.get("teacher_id")
            if tid is not None and str(tid).strip() != "":
                try:
                    prof = Teacher.objects.get(pk=int(tid))
                except (ValueError, Teacher.DoesNotExist) as exc:
                    raise PermissionDenied("Invalid teacher_id.") from exc
        if prof is None:
            raise PermissionDenied(
                "This report is for teachers, or admins with ?teacher_id=.",
            )

        date_from, date_to = _parse_date_range(request)

        course_ids_from_schedule = list(
            ScheduledClass.objects.filter(teacher_id=prof.pk)
            .exclude(course_id__isnull=True)
            .values_list("course_id", flat=True)
            .distinct()
        )
        course_ids_assigned = list(
            Course.objects.filter(teacher_id=prof.pk).values_list("id", flat=True)
        )
        ta_sections_by_course: dict[int, set[int]] = defaultdict(set)
        portal_assignment_count = 0
        for row in TeachingAssignment.objects.filter(teacher_id=prof.pk).values(
            "course_id",
            "section_id",
        ):
            ta_sections_by_course[row["course_id"]].add(row["section_id"])
            portal_assignment_count += 1
        ta_course_ids = list(ta_sections_by_course.keys())
        use_portal_assignments = portal_assignment_count > 0

        ta_sc_q = Q()
        for _cid, _sids in ta_sections_by_course.items():
            for _sid in _sids:
                ta_sc_q |= Q(course_id=_cid, section_id=_sid)

        if use_portal_assignments:
            all_teacher_course_ids = sorted(set(ta_course_ids))
        else:
            all_teacher_course_ids = sorted(
                set(course_ids_from_schedule)
                | set(course_ids_assigned)
                | set(ta_course_ids),
                )
        teacher_course_ids = list(all_teacher_course_ids)

        if use_portal_assignments and ta_sc_q:
            slot_counts = (
                ScheduledClass.objects.filter(teacher_id=prof.pk)
                .filter(ta_sc_q)
                .exclude(course_id__isnull=True)
                .values("course_id")
                .annotate(n=Count("id"))
            )
        else:
            slot_counts = (
                ScheduledClass.objects.filter(teacher_id=prof.pk)
                .exclude(course_id__isnull=True)
                .values("course_id")
                .annotate(n=Count("id"))
            )
        slots_by_course = {row["course_id"]: row["n"] for row in slot_counts}

        courses_by_id = {
            c.pk: c
            for c in Course.objects.filter(pk__in=all_teacher_course_ids)
        }
        teaching_assignments: list[dict[str, Any]] = []
        all_sections_for_meta: set[int] = set()
        course_to_section_ids: dict[int, set[int]] = {}

        for cid in all_teacher_course_ids:
            c = courses_by_id.get(cid)
            if c is None:
                try:
                    c = Course.objects.get(pk=cid)
                except Course.DoesNotExist:
                    continue
            if use_portal_assignments:
                sec_union = sorted(ta_sections_by_course.get(cid, set()))
            else:
                sec_slots = set(
                    ScheduledClass.objects.filter(
                        teacher_id=prof.pk,
                        course_id=cid,
                    ).values_list("section_id", flat=True),
                )
                base_secs = set(
                    Student.objects.filter(courses=c)
                    .exclude(section_id__isnull=True)
                    .values_list("section_id", flat=True)
                    .distinct(),
                    )
                sec_union = sorted(base_secs | sec_slots)
            course_to_section_ids[cid] = set(sec_union)
            for sid in sec_union:
                all_sections_for_meta.add(sid)
            section_objs = {s.pk: s for s in Section.objects.filter(pk__in=sec_union)}
            sections_payload = []
            for sid in sec_union:
                sec_obj = section_objs.get(sid)
                roster_c = (
                    Student.objects.filter(section_id=sid, courses=c)
                    .distinct()
                    .count()
                )
                sections_payload.append(
                    {
                        "section_id": sid,
                        "label": sec_obj.label if sec_obj else "",
                        "cohort": str(sec_obj) if sec_obj else "",
                        "roster_students": roster_c,
                        "from_admin_assignment": sid in ta_sections_by_course.get(
                            cid,
                            set(),
                        ),
                    },
                )
            teaching_assignments.append(
                {
                    "course_id": c.pk,
                    "code": c.code,
                    "name": c.name,
                    "catalog_instructor": c.teacher_id == prof.pk,
                    "scheduled_slots": slots_by_course.get(cid, 0),
                    "section_count": len(sec_union),
                    "sections": sections_payload,
                },
            )
        teaching_assignments.sort(key=lambda x: x["code"])

        if use_portal_assignments and ta_sc_q:
            schedule_section_ids = set(
                ScheduledClass.objects.filter(teacher_id=prof.pk)
                .filter(ta_sc_q)
                .values_list("section_id", flat=True),
                )
        else:
            schedule_section_ids = set(
                ScheduledClass.objects.filter(teacher_id=prof.pk).values_list(
                    "section_id",
                    flat=True,
                ),
            )

        req_course = _parse_id_param(request, "course_id")
        req_section = _parse_id_param(request, "section_id")
        filter_course_id = (
            req_course if req_course in set(all_teacher_course_ids) else None
        )
        filter_section_id: int | None = None
        if req_section is not None:
            if filter_course_id is not None:
                if req_section in course_to_section_ids.get(filter_course_id, set()):
                    filter_section_id = req_section
            elif req_section in schedule_section_ids | all_sections_for_meta:
                filter_section_id = req_section

        sc_base = ScheduledClass.objects.filter(teacher_id=prof.pk)
        if use_portal_assignments and ta_sc_q:
            sc_base = sc_base.filter(ta_sc_q)
        if filter_course_id is not None:
            sc_base = sc_base.filter(course_id=filter_course_id)
        if filter_section_id is not None:
            sc_base = sc_base.filter(section_id=filter_section_id)

        face_presence = FaceLecturePresence.objects.filter(
            session__scheduled_class__teacher_id=prof.pk,
            session__scheduled_class__in=sc_base,
            session__status=FaceLectureSession.Status.FINALIZED,
            finalized_present__isnull=False,
        )
        if date_from:
            face_presence = face_presence.filter(session__session_date__gte=date_from)
        if date_to:
            face_presence = face_presence.filter(session__session_date__lte=date_to)

        face_sessions_qs = FaceLectureSession.objects.filter(
            scheduled_class__teacher_id=prof.pk,
            scheduled_class__in=sc_base,
            status=FaceLectureSession.Status.FINALIZED,
        )
        if date_from:
            face_sessions_qs = face_sessions_qs.filter(session_date__gte=date_from)
        if date_to:
            face_sessions_qs = face_sessions_qs.filter(session_date__lte=date_to)
        face_session_count = face_sessions_qs.count()

        manual_q = AttendanceRecord.objects.filter(session__teacher_id=prof.user_id)
        if use_portal_assignments and ta_sc_q:
            ta_manual_q = Q()
            for _cid, _sids in ta_sections_by_course.items():
                for _sid in _sids:
                    ta_manual_q |= Q(
                        session__course_id=_cid,
                        student__section_id=_sid,
                    )
            manual_q = manual_q.filter(ta_manual_q)
        if filter_course_id is not None:
            manual_q = manual_q.filter(session__course_id=filter_course_id)
        if filter_section_id is not None:
            manual_q = manual_q.filter(student__section_id=filter_section_id)
        if date_from:
            manual_q = manual_q.filter(session__date__gte=date_from)
        if date_to:
            manual_q = manual_q.filter(session__date__lte=date_to)

        magg = manual_q.aggregate(
            total=Count("id"),
            present=Count("id", filter=Q(status=AttendanceStatus.PRESENT)),
            absent=Count("id", filter=Q(status=AttendanceStatus.ABSENT)),
            late=Count("id", filter=Q(status=AttendanceStatus.LATE)),
        )
        manual_session_ids = list(
            manual_q.values_list("session_id", flat=True).distinct(),
        )
        manual_session_count = AttendanceSession.objects.filter(
            id__in=manual_session_ids
        ).count()

        per_scheduled_class: dict[int, dict[str, Any]] = defaultdict(
            lambda: {"present": 0, "absent": 0, "per_session": {}},
        )

        face_marks = {"present": 0, "absent": 0, "total": 0}
        qs_iter = face_presence.select_related(
            "session",
            "session__scheduled_class",
            "session__scheduled_class__section",
            "session__scheduled_class__course",
            "session__scheduled_class__room",
            "student",
            "student__user",
            "student__section",
        )
        for row in qs_iter.iterator(chunk_size=500):
            sess = row.session
            sc = sess.scheduled_class
            is_present = bool(row.finalized_present)
            face_marks["total"] += 1
            if is_present:
                face_marks["present"] += 1
            else:
                face_marks["absent"] += 1

            bucket = per_scheduled_class[sc.id]
            if is_present:
                bucket["present"] += 1
            else:
                bucket["absent"] += 1
            ps = bucket["per_session"].setdefault(
                sess.id,
                {
                    "present": 0,
                    "absent": 0,
                    "session_date": None,
                    "status": sess.status,
                },
            )
            ps["session_date"] = sess.session_date.isoformat()
            if is_present:
                ps["present"] += 1
            else:
                ps["absent"] += 1

        section_ids_schedule_set = schedule_section_ids
        section_ids_from_courses: set[int] = set()
        if course_ids_assigned:
            section_ids_from_courses = set(
                Student.objects.filter(courses__id__in=course_ids_assigned)
                .exclude(section_id__isnull=True)
                .values_list("section_id", flat=True)
                .distinct(),
                )

        section_roster_counts: dict[int, int] = {}
        all_section_ids: list[int]

        if filter_course_id is not None and filter_section_id is not None:
            c_obj = courses_by_id.get(filter_course_id) or Course.objects.filter(
                pk=filter_course_id
            ).first()
            all_section_ids = [filter_section_id]
            if c_obj:
                section_roster_counts[filter_section_id] = (
                    Student.objects.filter(
                        section_id=filter_section_id,
                        courses=c_obj,
                    )
                    .distinct()
                    .count()
                )
            else:
                section_roster_counts[filter_section_id] = 0
        elif filter_course_id is not None:
            c_obj = courses_by_id.get(filter_course_id) or Course.objects.filter(
                pk=filter_course_id
            ).first()
            all_section_ids = sorted(course_to_section_ids.get(filter_course_id, set()))
            if c_obj:
                for sid in all_section_ids:
                    section_roster_counts[sid] = (
                        Student.objects.filter(section_id=sid, courses=c_obj)
                        .distinct()
                        .count()
                    )
            else:
                for sid in all_section_ids:
                    section_roster_counts[sid] = 0
        elif filter_section_id is not None:
            all_section_ids = [filter_section_id]
            section_roster_counts[filter_section_id] = (
                Student.objects.filter(
                    section_id=filter_section_id,
                    courses__id__in=teacher_course_ids,
                )
                .distinct()
                .count()
            )
        else:
            if use_portal_assignments:
                all_section_ids = sorted(all_sections_for_meta)
                for sid in all_section_ids:
                    student_ids: set[int] = set()
                    for cid in all_teacher_course_ids:
                        if sid not in ta_sections_by_course.get(cid, set()):
                            continue
                        co = courses_by_id.get(cid) or Course.objects.filter(pk=cid).first()
                        if co is None:
                            continue
                        student_ids.update(
                            Student.objects.filter(
                                section_id=sid,
                                courses=co,
                            ).values_list("pk", flat=True),
                        )
                    section_roster_counts[sid] = len(student_ids)
            else:
                all_section_ids = sorted(
                    section_ids_schedule_set | section_ids_from_courses,
                    )
                for sid in all_section_ids:
                    student_ids: set[int] = set()
                    if sid in section_ids_schedule_set:
                        student_ids.update(
                            Student.objects.filter(section_id=sid).values_list(
                                "pk",
                                flat=True,
                            ),
                        )
                    if course_ids_assigned:
                        student_ids.update(
                            Student.objects.filter(
                                section_id=sid,
                                courses__id__in=course_ids_assigned,
                            ).values_list("pk", flat=True),
                        )
                    section_roster_counts[sid] = len(student_ids)

        roster_students = sum(section_roster_counts.values())

        course_section_roster: dict[tuple[int, int], int] = {}
        for cid, sid in (
            sc_base.exclude(course_id__isnull=True)
                .exclude(section_id__isnull=True)
                .values_list("course_id", "section_id")
                .distinct()
        ):
            c_row = courses_by_id.get(cid)
            if c_row is None:
                c_row = Course.objects.filter(pk=cid).first()
            if c_row and sid:
                course_section_roster[(cid, sid)] = (
                    Student.objects.filter(section_id=sid, courses=c_row)
                    .distinct()
                    .count()
                )

        weekday_names = dict(ScheduledClass.Weekday.choices)
        subject_section_lectures: list[dict[str, Any]] = []
        for sc in sc_base.select_related("section", "course", "room").order_by(
            "course__code",
            "section__label",
            "day_of_week",
            "start_time",
        ):
            agg = per_scheduled_class.get(
                sc.id,
                {"present": 0, "absent": 0, "per_session": {}},
            )
            sessions_map = agg["per_session"]
            lectures = sorted(
                (
                    {
                        "session_id": sid,
                        "session_date": v["session_date"],
                        "present": v["present"],
                        "absent": v["absent"],
                        "total": v["present"] + v["absent"],
                    }
                    for sid, v in sessions_map.items()
                ),
                key=lambda x: x["session_date"] or "",
            )
            sec = sc.section
            slot_day = weekday_names.get(sc.day_of_week, "")
            st_s = sc.start_time.isoformat()[:5] if sc.start_time else "—"
            en_s = sc.end_time.isoformat()[:5] if sc.end_time else "—"
            sid_key = sc.section_id or 0
            if sc.course_id and sc.section_id:
                roster_for_slot = course_section_roster.get(
                    (sc.course_id, sc.section_id),
                    section_roster_counts.get(sid_key, 0),
                )
            else:
                roster_for_slot = section_roster_counts.get(sid_key, 0)
            subject_section_lectures.append(
                {
                    "subject_title": sc.display_subject(),
                    "course_id": sc.course_id,
                    "course_code": sc.course.code if sc.course else None,
                    "section_id": sc.section_id,
                    "section_label": sec.label if sec else "",
                    "section_cohort": str(sec) if sec else "",
                    "roster_students": roster_for_slot,
                    "scheduled_class_id": sc.pk,
                    "slot_summary": f"{slot_day} {st_s}–{en_s}",
                    "room_code": sc.room.code if sc.room else None,
                    "lecture_count": len(lectures),
                    "lectures": lectures,
                    "slot_face_present": agg["present"],
                    "slot_face_absent": agg["absent"],
                },
            )

        sec_lecture_n = defaultdict(int)
        sec_present_n = defaultdict(int)
        sec_absent_n = defaultdict(int)
        for row in subject_section_lectures:
            sid = row["section_id"]
            if sid is None:
                continue
            sec_lecture_n[sid] += row["lecture_count"]
            for lec in row["lectures"]:
                sec_present_n[sid] += lec["present"]
                sec_absent_n[sid] += lec["absent"]

        sections_by_id = {
            s.pk: s for s in Section.objects.filter(id__in=all_section_ids)
        }
        section_summaries: list[dict[str, Any]] = []
        for sid in all_section_ids:
            sec_obj = sections_by_id.get(sid)
            section_summaries.append(
                {
                    "section_id": sid,
                    "label": sec_obj.label if sec_obj else "",
                    "cohort": str(sec_obj) if sec_obj else "",
                    "roster_students": section_roster_counts.get(sid, 0),
                    "finalized_lectures": sec_lecture_n[sid],
                    "total_present_marks": sec_present_n[sid],
                    "total_absent_marks": sec_absent_n[sid],
                },
            )

        teaching_courses = [
            {
                "course_id": a["course_id"],
                "code": a["code"],
                "name": a["name"],
                "scheduled_slots": a["scheduled_slots"],
            }
            for a in teaching_assignments
        ]

        scope_meta = {
            "courses_count": len(teaching_assignments),
            "sections_distinct_count": len(all_sections_for_meta),
            "portal_assignments_count": portal_assignment_count,
            "uses_portal_assignments": use_portal_assignments,
            "assignments_strict_scope": use_portal_assignments,
        }

        overview = {
            "face_lecture_sessions": face_session_count,
            "face_student_marks": face_marks,
            "manual_records": {
                "total": magg["total"] or 0,
                "present": magg["present"] or 0,
                "absent": magg["absent"] or 0,
                "late": magg["late"] or 0,
            },
            "manual_sessions_distinct": manual_session_count,
            "scheduled_slots": sc_base.count(),
            "roster_students": roster_students,
            "sections_in_scope": len(all_section_ids),
            "courses_teaching": (
                len(all_teacher_course_ids)
                if use_portal_assignments
                else len(set(course_ids_assigned))
            ),
            "courses_in_scope": len(teaching_assignments),
        }

        return Response(
            {
                "teacher_id": prof.pk,
                "date_from": date_from.isoformat() if date_from else None,
                "date_to": date_to.isoformat() if date_to else None,
                "uses_portal_assignments": use_portal_assignments,
                "filters_applied": {
                    "course_id": filter_course_id,
                    "section_id": filter_section_id,
                },
                "scope_meta": scope_meta,
                "teaching_assignments": teaching_assignments,
                "overview": overview,
                "section_summaries": section_summaries,
                "subject_section_lectures": subject_section_lectures,
                "teaching_courses": teaching_courses,
            },
        )


class AdminAttendanceAnalyticsView(TeacherAttendanceAnalyticsView):
    """Institution-wide analytics for admins. Can optionally filter by teacher_id."""

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user = request.user

        if (
            getattr(user, "role", None) != Role.ADMIN
            and not user.is_superuser
        ):
            raise PermissionDenied("Admins only.")

        teacher_id = request.query_params.get("teacher_id")

        if not teacher_id:
            first_teacher = Teacher.objects.first()

            if not first_teacher:
                return Response(
                    {
                        "teachers": [],
                        "teaching_assignments": [],
                        "subject_section_lectures": [],
                    }
                )

            request.GET._mutable = True
            request.GET["teacher_id"] = str(first_teacher.id)
            request.GET._mutable = False

        response = super().get(request)
        data = response.data

        data["teachers"] = list(
            Teacher.objects.select_related("user")
            .values(
                "id",
                "user__first_name",
                "user__last_name",
            )
        )

        data["teachers"] = [
            {
                "id": t["id"],
                "name": f"{t['user__first_name']} {t['user__last_name']}".strip(),
            }
            for t in data["teachers"]
        ]

        return Response(data)
