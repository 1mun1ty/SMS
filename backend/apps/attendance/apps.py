import logging
import os
import sys

from django.apps import AppConfig

logger = logging.getLogger(__name__)


class AttendanceConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.attendance"
    label = "attendance"

    def ready(self) -> None:
        from django.conf import settings

        if not getattr(settings, "FACE_LECTURE_AUTOTICK", True):
            logger.info("Face lecture autotick disabled (FACE_LECTURE_AUTOTICK=false).")
            return
        if getattr(settings, "FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS", False):
            logger.info(
                "FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS=true — background autotick daemon not "
                "started; roster ticks come from the teacher Live Monitor (or Face attendance for webcams).",
            )
            return
        if os.environ.get("SKIP_FACE_LECTURE_AUTOTICK", "").lower() in (
            "1",
            "true",
            "yes",
        ):
            logger.info("Face lecture autotick skipped (SKIP_FACE_LECTURE_AUTOTICK).")
            return

        force = getattr(settings, "FACE_LECTURE_AUTOTICK_FORCE_START", False)
        # Parent autoreloader process must not start worker threads (child has RUN_MAIN=true).
        if (
            "runserver" in sys.argv
            and os.environ.get("RUN_MAIN") != "true"
            and not force
        ):
            logger.debug(
                "Face lecture autotick deferred (runserver parent; child process will start).",
            )
            return

        from apps.attendance.face_lecture_daemon import (
            start_face_lecture_autotick_daemon,
        )

        if force and "runserver" in sys.argv:
            logger.warning(
                "FACE_LECTURE_AUTOTICK_FORCE_START=true — starting autotick even outside "
                "RUN_MAIN child; only use for debugging single-process runserver.",
            )

        start_face_lecture_autotick_daemon()
