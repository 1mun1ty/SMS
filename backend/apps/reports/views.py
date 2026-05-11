from __future__ import annotations

from collections import defaultdict
from typing import Any

from django.db.models import Count, Q
from django.utils.dateparse import parse_date
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.attendance.models import (
    AttendanceRecord,
    AttendanceSession,
    AttendanceStatus,
    FaceLecturePresence,
    FaceLectureSession,
)
from apps.monitoring.models import Detection, MonitoringSession
from apps.scheduling.models import ScheduledClass
from apps.students.models import Course, Section, Student
from apps.teachers.models import Teacher, TeachingAssignment


class DashboardStatsView(APIView):
    """Top-level counters for staff portal analytics."""

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        return Response(
            {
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
        )


class StudentAttendanceReportView(APIView):
    """Attendance summary for a single student (used by student portal)."""

    permission_classes = (IsAuthenticated,)

    def get(self, request, student_id: int):
        user = request.user
        role = getattr(user, "role", None)
        if role == Role.STUDENT:
            prof = getattr(user, "student_profile", None)
            if prof is None or prof.pk != student_id:
                raise PermissionDenied(
                    "You may only view your own attendance summary.",
                )
        elif role not in (Role.ADMIN, Role.TEACHER) and not user.is_superuser:
            raise PermissionDenied("Not allowed to view this report.")

        qs = AttendanceRecord.objects.filter(student_id=student_id)
        rec = qs.aggregate(
            total=Count("id"),
            present=Count("id", filter=Q(status=AttendanceStatus.PRESENT)),
            absent=Count("id", filter=Q(status=AttendanceStatus.ABSENT)),
            late=Count("id", filter=Q(status=AttendanceStatus.LATE)),
        )

        face_qs = FaceLecturePresence.objects.filter(
            student_id=student_id,
            session__status=FaceLectureSession.Status.FINALIZED,
            finalized_present__isnull=False,
        )
        face = face_qs.aggregate(
            total=Count("id"),
            present=Count("id", filter=Q(finalized_present=True)),
            absent=Count("id", filter=Q(finalized_present=False)),
        )

        totals = {
            "total": (rec["total"] or 0) + (face["total"] or 0),
            "present": (rec["present"] or 0) + (face["present"] or 0),
            "absent": (rec["absent"] or 0) + (face["absent"] or 0),
            "late": rec["late"] or 0,
        }
        # Percentage: treat "late" as attended (same as manual-only logic).
        attended = (
            (rec["present"] or 0)
            + (rec["late"] or 0)
            + (face["present"] or 0)
        )
        total_marks = totals["total"]
        percentage = (attended / total_marks * 100) if total_marks else 0.0
        return Response(
            {
                "student_id": student_id,
                "totals": totals,
                "attendance_percentage": round(percentage, 2),
                "sources": {
                    "manual_sessions": {
                        "total": rec["total"] or 0,
                        "present": rec["present"] or 0,
                        "absent": rec["absent"] or 0,
                        "late": rec["late"] or 0,
                    },
                    "face_lectures_finalized": {
                        "total": face["total"] or 0,
                        "present": face["present"] or 0,
                        "absent": face["absent"] or 0,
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

    Face lecture stats use that teacher's scheduled classes. Manual attendance counts
    only sessions where ``AttendanceSession.teacher`` is that teacher's user, so rows
    never bleed from other faculty on the same course code.

    Scope uses ``TeachingAssignment`` when present, else ``Course.teacher`` plus
    timetable and enrollments. Query: ``date_from``, ``date_to``, ``course_id``,
    ``section_id``.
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
            # Strict: report only admin-assigned course+section pairs (not extra timetable/catalog).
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

        # Manual marks must belong to sessions this teacher ran (not “anyone teaching
        # the same course” — otherwise reports leak across faculty).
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
