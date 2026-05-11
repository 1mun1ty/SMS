import logging
import os
import sys

from django.apps import AppConfig

logger = logging.getLogger(__name__)


class MonitoringConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.monitoring"
    label = "monitoring"

    def ready(self) -> None:
        from django.conf import settings

        if not getattr(settings, "CAMERA_BACKGROUND_WORKERS", True):
            logger.info("Camera background workers disabled (CAMERA_BACKGROUND_WORKERS=false).")
            return
        if os.environ.get("SKIP_CAMERA_BACKGROUND_WORKERS", "").lower() in (
            "1",
            "true",
            "yes",
        ):
            logger.info("Camera background workers skipped (SKIP_CAMERA_BACKGROUND_WORKERS).")
            return

        force = getattr(settings, "CAMERA_BACKGROUND_WORKERS_FORCE_START", False)
        if (
            "runserver" in sys.argv
            and os.environ.get("RUN_MAIN") != "true"
            and not force
        ):
            logger.debug(
                "Camera background workers deferred (runserver parent; child process will start).",
            )
            return

        from apps.monitoring.camera_worker_daemon import (
            start_camera_background_workers_daemon,
        )

        if force and "runserver" in sys.argv:
            logger.warning(
                "CAMERA_BACKGROUND_WORKERS_FORCE_START=true — starting background workers "
                "even outside RUN_MAIN child; debugging only.",
            )

        start_camera_background_workers_daemon()
