"""
Background face-lecture ticks for classroom cameras (MJPEG / snapshot / RTSP).

Runs in a daemon thread started from ``AttendanceConfig.ready()`` when
``FACE_LECTURE_AUTOTICK`` is true. Ensures an active session exists for each
scheduled class currently in its bell window, pulls frames server-side, and
finalizes sessions when the window ends — without requiring the teacher to
keep the Face attendance browser tab open.

Notes
-----
* Uses :func:`now_for_face_slots` — ``FACE_LECTURE_SLOT_TIMEZONE`` or ``TIME_ZONE``
  must match the wall clock used on your weekly timetable (the teacher UI uses the
  browser's local time).
* Safe for ``manage.py runserver`` (single process). Multiple Gunicorn workers
  without coordination could duplicate ticks — disable autotick or use one worker.
"""

from __future__ import annotations

import logging
import threading
import time

from django.conf import settings
from django.db import OperationalError, close_old_connections
from django.utils import timezone

logger = logging.getLogger(__name__)

_last_tick_mono: dict[int, float] = {}


def now_for_face_slots():
    """
    Wall-clock instant used to decide if a weekly class slot is «active».

    Prefer ``FACE_LECTURE_SLOT_TIMEZONE`` so bell windows match real class times even when
    ``TIME_ZONE`` is UTC; otherwise use Django's configured ``TIME_ZONE``.
    """
    from zoneinfo import ZoneInfo

    tz_name = (getattr(settings, "FACE_LECTURE_SLOT_TIMEZONE", None) or "").strip()
    if not tz_name:
        tz_name = getattr(settings, "TIME_ZONE", "UTC") or "UTC"
    try:
        return timezone.now().astimezone(ZoneInfo(tz_name))
    except Exception:
        logger.warning(
            "Invalid FACE_LECTURE_SLOT_TIMEZONE or TIME_ZONE %r — falling back to localtime().",
            tz_name,
            exc_info=True,
        )
        return timezone.localtime(timezone.now())


def _run_cycle() -> None:
    from apps.attendance.face_lecture import (
        ensure_active_face_lecture_session,
        finalize_face_lecture_session,
        scheduled_slot_covers_datetime,
        tick_face_lecture_server_camera,
    )
    from apps.attendance.models import FaceLectureSession
    from apps.monitoring.capture import server_transport_for_camera
    from apps.scheduling.models import ScheduledClass

    interval = float(getattr(settings, "FACE_LECTURE_AUTOTICK_INTERVAL", 4.0))
    now = now_for_face_slots()
    today = now.date()

    active_qs = FaceLectureSession.objects.filter(
        status=FaceLectureSession.Status.ACTIVE,
    ).select_related(
        "scheduled_class",
        "scheduled_class__classroom_camera",
        "camera",
    )

    for session in active_qs.iterator():
        sc = session.scheduled_class
        try:
            if session.session_date < today:
                finalize_face_lecture_session(session)
                continue
            if session.session_date != today:
                continue
            if not scheduled_slot_covers_datetime(sc, now):
                finalize_face_lecture_session(session)
        except OperationalError as exc:
            if "locked" in str(exc).lower() or "busy" in str(exc).lower():
                logger.warning(
                    "finalize deferred (sqlite busy) session=%s",
                    getattr(session, "pk", "?"),
                )
            else:
                logger.exception(
                    "finalize sweep failed session=%s",
                    getattr(session, "pk", "?"),
                )
        except Exception:
            logger.exception(
                "finalize sweep failed session=%s",
                getattr(session, "pk", "?"),
            )

    for sc in (
        ScheduledClass.objects.filter(day_of_week=now.weekday())
        .select_related("classroom_camera")
        .iterator()
    ):
        try:
            if not scheduled_slot_covers_datetime(sc, now):
                continue
            cam = sc.classroom_camera
            if cam is None:
                continue
            if server_transport_for_camera(cam) is None:
                continue

            sess = ensure_active_face_lecture_session(sc, today)
            try:
                from apps.monitoring.worker import registry as detection_registry

                detection_registry.get_or_start(cam)
            except Exception:
                logger.debug("Could not warm detection worker for camera %s", cam.id, exc_info=True)

            mono = time.monotonic()
            prev = _last_tick_mono.get(sess.id, mono - interval)
            delta = min(120.0, max(0.5, mono - prev))
            _last_tick_mono[sess.id] = mono

            payload, err_status, detail = tick_face_lecture_server_camera(sess, delta)
            if err_status and err_status >= 500:
                logger.warning(
                    "Face autotick failed session=%s camera=%s: %s",
                    sess.id,
                    cam.id,
                    detail,
                )
            elif payload is not None:
                logger.debug(
                    "Face autotick ok session=%s faces_seen=%s matched=%s",
                    sess.id,
                    payload.get("faces_seen"),
                    payload.get("matched_student_ids"),
                )
        except Exception:
            logger.exception("Face autotick error scheduled_class=%s", sc.pk)


def _daemon_loop() -> None:
    interval = max(1.0, float(getattr(settings, "FACE_LECTURE_AUTOTICK_INTERVAL", 4.0)))
    while True:
        try:
            close_old_connections()
            _run_cycle()
        except Exception:
            logger.exception("Face lecture autotick cycle crashed")
        finally:
            close_old_connections()
        time.sleep(interval)


def start_face_lecture_autotick_daemon() -> None:
    t = threading.Thread(
        target=_daemon_loop,
        name="face-lecture-autotick",
        daemon=True,
    )
    t.start()
    logger.info(
        "Face lecture autotick daemon started (interval=%ss)",
        getattr(settings, "FACE_LECTURE_AUTOTICK_INTERVAL", 4.0),
    )
