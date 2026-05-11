"""
Per-camera background detection worker.

A `DetectionWorker` is one Python thread that continuously:
  1. Grabs the latest frame from `capture_manager`
  2. Runs the YOLO + InsightFace pipeline
  3. Caches the result in memory

API views then call ``registry.get_or_start(camera)`` and read the cached
result with ``worker.latest()`` — turning a 200-500ms blocking inference
call per HTTP request into a ~1ms cache lookup.

This produces real "live surveillance" behaviour: detection runs as fast
as the host CPU allows (capped at ``MAX_LOOP_HZ``), independently of how
often the browser polls.

Workers self-destruct after ``WORKER_IDLE_SHUTDOWN`` seconds without a
ping (i.e. the dashboard tab was closed) so we never run inference on
abandoned cameras.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from dataclasses import dataclass
from typing import Dict, Optional

logger = logging.getLogger(__name__)


# Tuning knobs --------------------------------------------------------
# seconds without a ping → worker exits
# Set WORKER_IDLE_SHUTDOWN_SECONDS=0 to keep running until server stops.
WORKER_IDLE_SHUTDOWN = int(os.environ.get("WORKER_IDLE_SHUTDOWN_SECONDS", "0"))
MAX_LOOP_HZ = int(os.environ.get("DETECTION_MAX_HZ", "22"))  # cap inference rate (CPU saver). Phone / IP cam
                            # path uses this; the UI SmoothTracker still draws
                            # at 60fps between samples. Raise via env if the host keeps up.
PERSIST_INTERVAL = 4.0      # seconds between bulk DB persists
ERROR_BACKOFF = 0.5         # how long to sleep after a frame failure

# Sustained heavy overlap between two *person* boxes (not fight classification).
CONTACT_IOU_THRESHOLD = float(os.environ.get("CONTACT_IOU_THRESHOLD", "0.22"))
CONTACT_ALERT_STREAK = max(
    3,
    int(os.environ.get("CONTACT_ALERT_STREAK_FRAMES", "14")),
)
CONTACT_STREAK_DECAY = max(1, int(os.environ.get("CONTACT_STREAK_DECAY", "2")))


@dataclass
class CachedResult:
    payload: dict
    timestamp: float        # unix seconds, when this result was produced


class DetectionWorker(threading.Thread):
    def __init__(self, camera) -> None:
        super().__init__(daemon=True, name=f"det-cam{camera.id}")
        self.camera = camera
        self._stop_evt = threading.Event()
        self._last_ping = time.time()
        self._latest: Optional[CachedResult] = None
        self._lock = threading.Lock()
        self._frame_counter = 0
        self._last_persist = 0.0
        self._contact_streak = 0

    # Public API -------------------------------------------------------

    def ping(self) -> None:
        """Mark the worker as still wanted by some HTTP client."""
        self._last_ping = time.time()

    def latest(self) -> Optional[CachedResult]:
        with self._lock:
            return self._latest

    def stop(self) -> None:
        self._stop_evt.set()

    # Loop -------------------------------------------------------------

    def run(self) -> None:  # noqa: C901 — clarity > brevity here
        # Imports are deferred so the module can be imported even if the
        # ML stack isn't installed (the import chain pulls in onnxruntime).
        try:
            from .capture import capture_manager
            from .ml.contact_heuristic import max_person_pair_iou
            from .ml.pipeline import analyze_frame as run_pipeline
            from .views import (
                _build_user_directory,
                _get_or_create_live_session,
                _persist_detections,
            )
        except Exception:
            logger.exception("Detection worker for camera %s failed to import deps", self.camera.id)
            return

        min_interval = 1.0 / MAX_LOOP_HZ
        session = None

        logger.info("Detection worker started for camera %s", self.camera.id)
        while not self._stop_evt.is_set():
            now = time.time()
            if WORKER_IDLE_SHUTDOWN > 0 and now - self._last_ping > WORKER_IDLE_SHUTDOWN:
                logger.info("Detection worker for camera %s idle, exiting.", self.camera.id)
                break

            t0 = time.perf_counter()
            frame = capture_manager.grab(self.camera)
            if frame is None:
                # Reflect the failure on the cached payload so the client
                # can show *why* the feed went dark, even when the worker
                # itself is otherwise healthy.
                err = capture_manager.last_error(self.camera.id)
                if err:
                    with self._lock:
                        self._latest = CachedResult(
                            payload={
                                "bodies": [],
                                "faces": [],
                                "matches": [],
                                "session_id": None,
                                "camera_id": self.camera.id,
                                "frame_width": 0,
                                "frame_height": 0,
                                "warming_up": False,
                                "error": err,
                                "capture_ms": None,
                                "inference_ms": None,
                                "total_ms": None,
                                "produced_at_ms": int(time.time() * 1000),
                                "worker_max_hz": MAX_LOOP_HZ,
                                "contact_hint": False,
                                "contact_alert": False,
                            },
                            timestamp=time.time(),
                        )
                self._stop_evt.wait(ERROR_BACKOFF)
                continue

            try:
                t_infer0 = time.perf_counter()
                result = run_pipeline(frame, match_faces=True)
                inference_ms = (time.perf_counter() - t_infer0) * 1000.0
            except Exception:
                logger.exception("Pipeline failed for camera %s", self.camera.id)
                self._stop_evt.wait(ERROR_BACKOFF)
                continue

            capture_ms = (t_infer0 - t0) * 1000.0
            total_ms = (time.perf_counter() - t0) * 1000.0

            self._frame_counter += 1
            height, width = frame.shape[:2]
            directory = _build_user_directory(result.matched_user_ids(), None)
            payload = result.to_dict(user_directory=directory)
            payload["camera_id"] = self.camera.id
            payload["frame_width"] = width
            payload["frame_height"] = height
            payload["frame_number"] = self._frame_counter
            payload["session_id"] = None
            payload["warming_up"] = False
            payload["error"] = None
            payload["capture_ms"] = round(capture_ms, 1)
            payload["inference_ms"] = round(inference_ms, 1)
            payload["total_ms"] = round(total_ms, 1)
            payload["produced_at_ms"] = int(time.time() * 1000)
            payload["worker_max_hz"] = MAX_LOOP_HZ

            max_iou = max_person_pair_iou(result.bodies)
            contact_hint = max_iou >= CONTACT_IOU_THRESHOLD
            if contact_hint:
                self._contact_streak += 1
            else:
                self._contact_streak = max(
                    0,
                    self._contact_streak - CONTACT_STREAK_DECAY,
                )
            payload["contact_hint"] = contact_hint
            payload["contact_alert"] = self._contact_streak >= CONTACT_ALERT_STREAK

            # Throttled DB writes — once every PERSIST_INTERVAL seconds at most.
            if (
                (result.bodies or result.faces)
                and now - self._last_persist > PERSIST_INTERVAL
            ):
                try:
                    if session is None:
                        session = _get_or_create_live_session(self.camera, None)
                    _persist_detections(
                        session, self.camera, result, directory, self._frame_counter
                    )
                    payload["session_id"] = session.id
                    self._last_persist = now
                except Exception:
                    logger.exception(
                        "Failed to persist detections for camera %s", self.camera.id
                    )

            with self._lock:
                self._latest = CachedResult(payload=payload, timestamp=time.time())

            elapsed = (time.perf_counter() - t0)
            sleep_for = max(0.0, min_interval - elapsed)
            if sleep_for:
                self._stop_evt.wait(sleep_for)

        logger.info("Detection worker for camera %s stopped", self.camera.id)


class WorkerRegistry:
    """Process-local registry of running detection workers, keyed by camera id."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._workers: Dict[int, DetectionWorker] = {}

    def get_or_start(self, camera) -> DetectionWorker:
        with self._lock:
            w = self._workers.get(camera.id)
            if w is not None and w.is_alive():
                w.ping()
                return w
            # Stale (thread already exited) — drop and start a new one.
            self._workers.pop(camera.id, None)
            w = DetectionWorker(camera)
            self._workers[camera.id] = w
            w.start()
            return w

    def latest_for(self, camera_id: int) -> Optional[CachedResult]:
        with self._lock:
            w = self._workers.get(camera_id)
        return w.latest() if w else None

    def stop(self, camera_id: int) -> None:
        with self._lock:
            w = self._workers.pop(camera_id, None)
        if w is not None:
            w.stop()

    def shutdown(self) -> None:
        with self._lock:
            workers = list(self._workers.values())
            self._workers.clear()
        for w in workers:
            w.stop()


registry = WorkerRegistry()
