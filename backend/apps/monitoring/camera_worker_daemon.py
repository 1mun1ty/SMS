"""
Keep per-camera detection workers warm for all active IP-style cameras.

Without this, workers only start when something calls ``registry.get_or_start``
(e.g. Live Monitor UI). The daemon periodically ensures each MJPEG / snapshot /
RTSP camera has a running worker and pings it so optional idle shutdown timers
never stop background inference.

Rows marked ``webcam`` but with an HTTP/RTSP URL are treated like IP cameras.
True browser-only webcams (no URL) are skipped.

Face **attendance** (roster / FaceLectureSession) still runs only during
scheduled class windows via ``face_lecture_daemon``; this thread only keeps
surveillance-style detection + cached payloads fresh.
"""

from __future__ import annotations

import logging
import threading
import time

from django.conf import settings
from django.db import close_old_connections

logger = logging.getLogger(__name__)


def _run_cycle() -> None:
    from apps.monitoring.capture import server_transport_for_camera
    from apps.monitoring.models import Camera, CameraSourceType
    from apps.monitoring.worker import registry as detection_registry

    qs = Camera.objects.filter(is_active=True, detection_enabled=True).order_by("id")
    for cam in qs.iterator():
        try:
            eff = server_transport_for_camera(cam)
            if eff is None:
                continue
            if eff == CameraSourceType.RTSP:
                try:
                    from apps.monitoring.streaming import stream_manager

                    stream_manager.start(cam)
                except Exception:
                    logger.debug(
                        "Could not start RTSP stream for camera %s",
                        cam.id,
                        exc_info=True,
                    )
            w = detection_registry.get_or_start(cam)
            w.ping()
        except Exception:
            logger.exception("Background worker ensure failed for camera %s", cam.pk)


def _daemon_loop() -> None:
    interval = max(
        5.0,
        float(getattr(settings, "CAMERA_BACKGROUND_WORKERS_INTERVAL", 15.0)),
    )
    while True:
        try:
            close_old_connections()
            _run_cycle()
        except Exception:
            logger.exception("Camera background worker cycle crashed")
        finally:
            close_old_connections()
        time.sleep(interval)


_daemon_thread: threading.Thread | None = None


def start_camera_background_workers_daemon() -> None:
    """Spawn daemon thread (idempotent)."""
    global _daemon_thread
    if _daemon_thread is not None and _daemon_thread.is_alive():
        return
    _daemon_thread = threading.Thread(
        target=_daemon_loop,
        name="camera-background-workers",
        daemon=True,
    )
    _daemon_thread.start()
    logger.info(
        "Camera background workers daemon started (interval=%ss)",
        getattr(settings, "CAMERA_BACKGROUND_WORKERS_INTERVAL", 15.0),
    )
