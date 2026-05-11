"""Face-based lecture attendance: duration math, frame ticks, finalize + notify."""

from __future__ import annotations

import json
import os
from datetime import date, datetime, timedelta, time

MIN_FACE_SCORE = float(os.environ.get("FACE_ATTENDANCE_MIN_SCORE", "0.32"))


def _sqlite_retry_busy(fn):
    """
    Retry SQLite ``database is locked`` / ``busy`` errors.

    Face ticks (browser + autotick thread) and finalize can overlap on one writer DB.
    """
    import time

    from django.conf import settings
    from django.db import OperationalError

    attempts = int(getattr(settings, "FACE_TICK_SQLITE_RETRIES", 16))
    base = float(getattr(settings, "FACE_TICK_SQLITE_SLEEP_S", 0.04))
    for attempt in range(attempts):
        try:
            return fn()
        except OperationalError as exc:
            msg = str(exc).lower()
            if "locked" not in msg and "busy" not in msg:
                raise
            if attempt + 1 >= attempts:
                raise
            time.sleep(base * (attempt + 1))


def coerce_manual_credit_student_ids(raw) -> list[int]:
    """
    Roster students the teacher linked to a visible unknown-face slot this tick.

    IDs must exist on ``Student``; capped to avoid abuse. Gallery matches still apply separately.
    """
    if raw is None:
        return []
    if isinstance(raw, str):
        raw = raw.strip()
        if not raw:
            return []
        try:
            raw = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return []
    if not isinstance(raw, (list, tuple)):
        return []
    from apps.students.models import Student

    out: list[int] = []
    seen: set[int] = set()
    for x in raw[:32]:
        try:
            pk = int(x)
        except (TypeError, ValueError):
            continue
        if pk < 1 or pk in seen:
            continue
        if Student.objects.filter(pk=pk).exists():
            seen.add(pk)
            out.append(pk)
    return out


def planned_duration_seconds(scheduled_class) -> int:
    """Nominal length of the scheduled slot from start_time to end_time."""
    start = scheduled_class.start_time
    end = scheduled_class.end_time
    d = datetime.today().date()
    a = datetime.combine(d, start)
    b = datetime.combine(d, end)
    if b <= a:
        b += timedelta(days=1)
    secs = int((b - a).total_seconds())
    return max(300, secs)


def roster_students(scheduled_class):
    from apps.students.models import Student

    return Student.objects.filter(section=scheduled_class.section).select_related(
        "user",
    )


def _time_to_minutes(t: time) -> float:
    return t.hour * 60 + t.minute + t.second / 60.0


def scheduled_slot_covers_datetime(scheduled_class, local_dt: datetime) -> bool:
    """
    True if ``local_dt`` falls inside this weekly slot's wall-clock window.

    Use ``timezone.localtime()`` for ``local_dt`` so it matches the school's TZ
    (configure Django ``TIME_ZONE``).
    """
    if local_dt.weekday() != scheduled_class.day_of_week:
        return False
    cur = local_dt.hour * 60 + local_dt.minute + local_dt.second / 60.0
    st = _time_to_minutes(scheduled_class.start_time)
    en = _time_to_minutes(scheduled_class.end_time)
    if en >= st:
        return st <= cur <= en
    return cur >= st or cur <= en


def _tick_smart_clock_updates(session_pk: int) -> None:
    """
    Must run inside ``transaction.atomic()``.

    Anchor the attendance denominator on the first successful tick (after ML) and
    subtract long gaps without ticks (model idle / browser closed).
    """
    from django.conf import settings
    from django.db import connection
    from django.db.models import F
    from django.utils import timezone

    from .models import FaceLectureSession as FLS

    if not getattr(settings, "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK", True):
        return

    gap_start = float(getattr(settings, "FACE_ATTENDANCE_IDLE_GAP_START_SECONDS", 12.0))
    gap_buf = float(getattr(settings, "FACE_ATTENDANCE_IDLE_GAP_BUFFER_SECONDS", 3.0))
    per_cap = float(getattr(settings, "FACE_ATTENDANCE_MAX_IDLE_EXCLUDED_PER_GAP", 300.0))
    anchor_on_first = getattr(settings, "FACE_ATTENDANCE_ANCHOR_ON_FIRST_TICK", True)

    # SQLite: avoid select_for_update on this hot path — it contends with finalize + ticks.
    qs = FLS.objects.filter(pk=session_pk, status=FLS.Status.ACTIVE)
    if connection.vendor != "sqlite":
        qs = qs.select_for_update()
    s = qs.first()
    if s is None:
        return
    now = timezone.now()
    if anchor_on_first and s.attendance_eligible_started_at is None:
        FLS.objects.filter(pk=s.pk).update(
            attendance_eligible_started_at=now,
            last_attendance_tick_at=now,
        )
        return

    last = s.last_attendance_tick_at
    extra_idle = 0.0
    if last is not None:
        gap = (now - last).total_seconds()
        if gap > gap_start:
            extra_idle = min(per_cap, max(0.0, gap - gap_buf))
    if last is None:
        FLS.objects.filter(pk=s.pk).update(last_attendance_tick_at=now)
        return

    FLS.objects.filter(pk=s.pk).update(
        last_attendance_tick_at=now,
        idle_seconds_excluded=F("idle_seconds_excluded") + extra_idle,
    )


def record_face_attendance_tick_activity(session_pk: int) -> None:
    """Standalone smart-clock update (legacy); prefer one atomic with presence writes."""
    from django.conf import settings
    from django.db import connection, transaction

    if not getattr(settings, "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK", True):
        return

    def once():
        with transaction.atomic():
            _tick_smart_clock_updates(session_pk)

    if connection.vendor == "sqlite":
        _sqlite_retry_busy(once)
    else:
        once()


def ensure_active_face_lecture_session(scheduled_class, session_date: date):
    """
    Get or create an ACTIVE :class:`~apps.attendance.models.FaceLectureSession`
    for this class occurrence (system use — no teacher permission check).
    """
    from django.db import connection, transaction

    from .models import FaceLecturePresence, FaceLectureSession

    def once():
        with transaction.atomic():
            qs = FaceLectureSession.objects.filter(
                scheduled_class=scheduled_class,
                session_date=session_date,
                status=FaceLectureSession.Status.ACTIVE,
            )
            if connection.vendor != "sqlite":
                qs = qs.select_for_update()
            existing = qs.first()
            if existing:
                return existing

            cam = getattr(scheduled_class, "classroom_camera", None)
            planned = planned_duration_seconds(scheduled_class)
            session = FaceLectureSession.objects.create(
                scheduled_class=scheduled_class,
                camera=cam,
                session_date=session_date,
                threshold_ratio=0.65,
                planned_duration_seconds=planned,
            )
            for st in roster_students(scheduled_class):
                FaceLecturePresence.objects.get_or_create(
                    session=session,
                    student=st,
                    defaults={"recognized_seconds": 0},
                )
            return session

    if connection.vendor == "sqlite":
        return _sqlite_retry_busy(once)
    return once()


def tick_face_lecture_server_camera(
    session,
    delta_seconds: float,
    *,
    manual_credit_student_ids: list[int] | None = None,
) -> tuple[dict | None, int | None, str | None]:
    """
    One server-side grab + ML tick for MJPEG / snapshot / RTSP.

    Returns ``(payload, None, None)`` on success, or ``(None, http_status, detail)``.
    """
    from apps.monitoring.capture import capture_manager, server_transport_for_camera
    from apps.monitoring.models import CameraSourceType

    from .models import FaceLectureSession as FLS

    if session.status != FLS.Status.ACTIVE:
        return None, 400, "Session is not active."

    delta_seconds = max(0.5, min(float(delta_seconds), 120.0))
    sc = session.scheduled_class
    cam = session.camera or sc.classroom_camera
    if cam is None:
        return None, 400, "No classroom camera is set on this scheduled class."

    eff = server_transport_for_camera(cam)
    if eff is None:
        return (
            None,
            400,
            "This camera has no server-pull URL (true browser webcams need the Face attendance page). "
            "In Live Monitor, either switch type to MJPEG/snapshot/RTSP or add your IP camera HTTP/RTSP URL.",
        )

    if eff == CameraSourceType.RTSP:
        try:
            from apps.monitoring.streaming import stream_manager

            stream_manager.start(cam)
        except Exception:
            pass

    try:
        frame = capture_manager.grab(cam)
    except ImportError:
        return (
            None,
            503,
            "ML dependencies missing. Install: pip install -r requirements-ml.txt",
        )
    if frame is None:
        err = capture_manager.last_error(cam.id)
        return (
            None,
            503,
            err or "Could not grab a frame from the camera.",
        )
    try:
        payload = apply_tick_from_bgr(
            session,
            frame,
            delta_seconds,
            manual_credit_student_ids=manual_credit_student_ids,
        )
    except ImportError:
        return (
            None,
            503,
            "ML dependencies missing. Install: pip install -r requirements-ml.txt",
        )
    if payload.get("error"):
        return None, 400, str(payload["error"])
    return payload, None, None


def apply_tick_from_bgr(
    session,
    image_bgr,
    delta_seconds: float,
    *,
    min_score: float | None = None,
    manual_credit_student_ids: list[int] | None = None,
) -> dict:
    """
    Run face pipeline on a BGR frame; each roster student matched gets
    ``delta_seconds`` added once (deduped per tick).
    """
    from django.db.models import F

    from apps.monitoring.ml.pipeline import analyze_frame
    from apps.students.models import Student

    from .models import FaceLecturePresence, FaceLectureSession as FLS

    min_score = MIN_FACE_SCORE if min_score is None else min_score
    delta_seconds = max(0.0, min(float(delta_seconds), 120.0))

    result = analyze_frame(image_bgr, match_faces=True)
    section_id = session.scheduled_class.section_id

    matched_ids: set[int] = set()
    for m in result.matches:
        if m is None:
            continue
        if m.score < min_score:
            continue
        st = (
            Student.objects.filter(user_id=m.user_id)
            .filter(section_id=section_id)
            .first()
        )
        if st is None:
            continue
        matched_ids.add(st.pk)

    for sid in coerce_manual_credit_student_ids(manual_credit_student_ids):
        matched_ids.add(sid)

    # Re-check after ML: the HTTP handler may have seen ACTIVE while another request
    # finalizes the session during analyze_frame; do not credit seconds post-finalize.
    if not FLS.objects.filter(pk=session.pk, status=FLS.Status.ACTIVE).exists():
        return {
            "error": "Session is not active.",
            "matched_student_ids": sorted(matched_ids),
            "delta_seconds": delta_seconds,
            "faces_seen": len(result.faces),
            "frame_width": int(image_bgr.shape[1]),
            "frame_height": int(image_bgr.shape[0]),
            "detection": {},
        }

    from django.conf import settings
    from django.db import connection, transaction

    def persist_tick_writes():
        with transaction.atomic():
            if getattr(settings, "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK", True):
                _tick_smart_clock_updates(session.pk)
            for sid in matched_ids:
                FaceLecturePresence.objects.get_or_create(
                    session=session,
                    student_id=sid,
                    defaults={"recognized_seconds": 0},
                )
                FaceLecturePresence.objects.filter(
                    session=session,
                    student_id=sid,
                ).update(
                    recognized_seconds=F("recognized_seconds") + delta_seconds,
                )

    if connection.vendor == "sqlite":
        _sqlite_retry_busy(persist_tick_writes)
    else:
        persist_tick_writes()

    h, w = image_bgr.shape[:2]
    try:
        from apps.monitoring.views import _build_user_directory

        directory = _build_user_directory(result.matched_user_ids(), None)
        viz = result.to_dict(user_directory=directory)
    except ImportError:
        viz = result.to_dict(user_directory={})

    return {
        "matched_student_ids": sorted(matched_ids),
        "delta_seconds": delta_seconds,
        "faces_seen": len(result.faces),
        "frame_width": int(w),
        "frame_height": int(h),
        "detection": viz,
    }


def apply_manual_credit_seconds(
    session,
    delta_seconds: float,
    raw_student_ids,
) -> dict:
    """
    Add ``delta_seconds`` to roster presences for teacher-tagged obscured students only.

    Used when the autotick daemon already pulls frames so we must not double-call ``tick_camera``,
    but the browser still knows which unknown slots map to which student IDs.
    """
    from django.db.models import F

    from .models import FaceLecturePresence, FaceLectureSession as FLS

    if session.status != FLS.Status.ACTIVE:
        return {"error": "Session is not active.", "manual_credit_student_ids": []}

    delta_seconds = max(0.0, min(float(delta_seconds), 120.0))
    ids = coerce_manual_credit_student_ids(raw_student_ids)
    if not ids:
        return {"manual_credit_student_ids": [], "delta_seconds": delta_seconds}

    if not FLS.objects.filter(pk=session.pk, status=FLS.Status.ACTIVE).exists():
        return {"error": "Session is not active.", "manual_credit_student_ids": []}

    from django.conf import settings
    from django.db import connection, transaction

    def persist_manual_writes():
        with transaction.atomic():
            if getattr(settings, "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK", True):
                _tick_smart_clock_updates(session.pk)
            for sid in ids:
                FaceLecturePresence.objects.get_or_create(
                    session=session,
                    student_id=sid,
                    defaults={"recognized_seconds": 0},
                )
                FaceLecturePresence.objects.filter(
                    session=session,
                    student_id=sid,
                ).update(
                    recognized_seconds=F("recognized_seconds") + delta_seconds,
                )

    if connection.vendor == "sqlite":
        _sqlite_retry_busy(persist_manual_writes)
    else:
        persist_manual_writes()

    return {
        "manual_credit_student_ids": sorted(ids),
        "delta_seconds": delta_seconds,
    }


def apply_tick(
    session,
    image_bytes: bytes,
    delta_seconds: float,
    *,
    min_score: float | None = None,
    manual_credit_student_ids: list[int] | None = None,
) -> dict:
    """Decode JPEG/PNG bytes then run :func:`apply_tick_from_bgr`."""
    import cv2
    import numpy as np

    file_bytes = np.asarray(bytearray(image_bytes), dtype=np.uint8)
    image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
    if image is None:
        return {"error": "Could not decode image.", "matched_student_ids": []}
    return apply_tick_from_bgr(
        session,
        image,
        delta_seconds,
        min_score=min_score,
        manual_credit_student_ids=manual_credit_student_ids,
    )


def _finalize_face_lecture_session_once(session_pk: int):
    """Single transaction attempt; see :func:`finalize_face_lecture_session`."""
    from django.conf import settings
    from django.db import transaction
    from django.utils import timezone

    from apps.scheduling.models import StudentNotification

    from .models import FaceLecturePresence, FaceLectureSession

    notifications: list[StudentNotification] = []

    with transaction.atomic():
        locked = (
            FaceLectureSession.objects.select_for_update()
            .filter(pk=session_pk, status=FaceLectureSession.Status.ACTIVE)
            .first()
        )
        if locked is None:
            return None

        now = timezone.now()
        smart = getattr(settings, "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK", True)
        anchor_on_first = getattr(settings, "FACE_ATTENDANCE_ANCHOR_ON_FIRST_TICK", True)
        anchor = (
            locked.attendance_eligible_started_at
            if smart
            and anchor_on_first
            and locked.attendance_eligible_started_at is not None
            else locked.started_at
        )
        elapsed_wall = max(1.0, (now - anchor).total_seconds())
        idle = max(0.0, float(locked.idle_seconds_excluded or 0.0)) if smart else 0.0
        trim = min(idle, max(0.0, elapsed_wall - 0.001))
        elapsed_real = max(1.0, elapsed_wall - trim)
        effective = max(
            60.0,
            min(float(locked.planned_duration_seconds), elapsed_real),
        )
        nominal_required = float(locked.threshold_ratio) * effective
        # Short wall-clock slots: tiny float noise + finalize/tick overlap can sit just
        # below nominal_required; cap grace so long sessions are not affected.
        grace = min(2.0, 0.01 * effective)
        bar = max(0.0, nominal_required - grace)

        sc = locked.scheduled_class
        subject = sc.display_subject()
        students = list(roster_students(sc))
        stu_ids = [st.pk for st in students]

        for sid in stu_ids:
            FaceLecturePresence.objects.get_or_create(
                session=locked,
                student_id=sid,
                defaults={"recognized_seconds": 0},
            )

        presences = {
            p.student_id: p
            for p in FaceLecturePresence.objects.filter(
                session=locked,
                student_id__in=stu_ids,
            )
            .select_for_update()
            .select_related("student", "student__user")
        }

        locked.ended_at = now
        locked.status = FaceLectureSession.Status.FINALIZED
        locked.save(update_fields=["ended_at", "status"])

        for st in students:
            presence = presences[st.pk]
            ratio = presence.recognized_seconds / effective
            present = presence.recognized_seconds >= bar
            presence.finalized_ratio = round(ratio, 4)
            presence.finalized_present = present
            presence.save(
                update_fields=["finalized_ratio", "finalized_present"],
            )
            notifications.append(
                StudentNotification(
                    user=st.user,
                    title=f"Attendance: {subject}",
                    body=(
                        f"{'You were marked PRESENT' if present else 'You were marked ABSENT'} "
                        f"for {locked.session_date}. Recognized ~{presence.recognized_seconds:.0f}s; "
                        f"needed ~{nominal_required:.0f}s ({locked.threshold_ratio:.0%} of ~{effective:.0f}s slot)."
                    ),
                    link="/portal/my-attendance",
                    scheduled_class=sc,
                ),
            )

        if notifications:
            StudentNotification.objects.bulk_create(notifications)

        return locked


def finalize_face_lecture_session(session):
    """Lock session, score roster, notify students. Idempotent if not ACTIVE."""
    import time

    from django.conf import settings as dj_settings
    from django.db import OperationalError

    from .models import FaceLectureSession

    if session.status != FaceLectureSession.Status.ACTIVE:
        return None

    attempts = int(getattr(dj_settings, "FACE_FINALIZE_BUSY_RETRIES", 12))
    base_sleep = float(getattr(dj_settings, "FACE_FINALIZE_BUSY_SLEEP_S", 0.05))
    pk = session.pk
    for attempt in range(attempts):
        try:
            return _finalize_face_lecture_session_once(pk)
        except OperationalError as exc:
            msg = str(exc).lower()
            if "locked" not in msg and "busy" not in msg:
                raise
            if attempt + 1 >= attempts:
                raise
            time.sleep(base_sleep * (attempt + 1))
    return None
