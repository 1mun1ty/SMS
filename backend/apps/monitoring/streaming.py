"""
RTSP -> HLS transcoding service.

Browsers cannot play RTSP directly. For surveillance / CCTV cameras we
spawn an FFmpeg subprocess per camera that pulls the RTSP stream and
writes a low-latency HLS playlist (`index.m3u8` + numbered .ts segments)
under ``MEDIA_ROOT/streams/{camera_id}/``. The browser then plays the
HLS playlist via hls.js.

The :class:`StreamManager` is a process-local singleton that tracks
running ffmpeg processes by camera id. It is NOT safe across multiple
worker processes (gunicorn workers, Celery, etc.) — for production the
streams should be moved into a dedicated worker / supervisor.

Status values
-------------
idle      - no ffmpeg running for this camera
starting  - ffmpeg spawned, playlist not yet visible
running   - playlist file exists and was modified recently
stopped   - ffmpeg process exited (cleanly or otherwise)
error     - failure starting ffmpeg (e.g. binary missing)
"""

from __future__ import annotations

import logging
import os
import shutil
import signal
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional
from urllib.parse import quote, urlparse, urlunparse

from django.conf import settings

from .models import Camera

logger = logging.getLogger(__name__)


HLS_SEGMENT_DURATION = 1  # seconds per .ts segment
HLS_PLAYLIST_SIZE = 3     # number of segments kept in the playlist
# ffmpeg auto-killed if no heartbeat for this long.
# Set STREAM_IDLE_TIMEOUT_SECONDS=0 to disable idle reaping.
IDLE_TIMEOUT_SECONDS = int(os.environ.get("STREAM_IDLE_TIMEOUT_SECONDS", "0"))


@dataclass
class StreamHandle:
    camera_id: int
    process: subprocess.Popen
    output_dir: Path
    started_at: float
    last_heartbeat: float
    log_path: Path

    def is_running(self) -> bool:
        return self.process.poll() is None


class StreamManager:
    """Process-local registry of running ffmpeg → HLS transcoders."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._handles: Dict[int, StreamHandle] = {}
        self._reaper_started = False

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def start(self, camera: Camera) -> dict:
        """Start (or noop if already running) the HLS stream for a camera."""
        if not camera.url:
            return {"status": "error", "detail": "Camera has no source URL."}
        if not _ffmpeg_available():
            return {
                "status": "error",
                "detail": (
                    "FFmpeg is not installed on the server. "
                    "Install it and ensure 'ffmpeg' is on PATH."
                ),
            }

        with self._lock:
            handle = self._handles.get(camera.id)
            if handle and handle.is_running():
                handle.last_heartbeat = time.time()
                return self._status_payload(camera, handle)

            output_dir = _stream_dir(camera.id)
            _reset_dir(output_dir)
            log_path = output_dir / "ffmpeg.log"

            cmd = _build_ffmpeg_command(camera, output_dir)
            logger.info("Starting ffmpeg for camera %s: %s", camera.id, " ".join(cmd))

            try:
                log_file = open(log_path, "ab", buffering=0)
                process = subprocess.Popen(
                    cmd,
                    stdout=log_file,
                    stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL,
                    creationflags=_subprocess_flags(),
                )
            except FileNotFoundError:
                return {
                    "status": "error",
                    "detail": "FFmpeg binary not found on PATH.",
                }
            except Exception as exc:  # pragma: no cover
                logger.exception("Failed to spawn ffmpeg for camera %s", camera.id)
                return {"status": "error", "detail": str(exc)}

            now = time.time()
            handle = StreamHandle(
                camera_id=camera.id,
                process=process,
                output_dir=output_dir,
                started_at=now,
                last_heartbeat=now,
                log_path=log_path,
            )
            self._handles[camera.id] = handle
            self._ensure_reaper()

        return self._status_payload(camera, handle)

    def stop(self, camera_id: int) -> dict:
        with self._lock:
            handle = self._handles.pop(camera_id, None)
        if not handle:
            return {"status": "idle"}
        _kill(handle.process)
        return {"status": "stopped"}

    def status(self, camera: Camera) -> dict:
        with self._lock:
            handle = self._handles.get(camera.id)
            if handle and not handle.is_running():
                self._handles.pop(camera.id, None)
                handle = None
        if handle is None:
            playlist = _stream_dir(camera.id) / "index.m3u8"
            if playlist.exists():
                # Stale playlist from a previous run.
                return {"status": "stopped", "hls_url": _playlist_url(camera.id)}
            return {"status": "idle"}
        return self._status_payload(camera, handle)

    def heartbeat(self, camera_id: int) -> None:
        """Mark a camera as actively viewed; resets the idle reaper."""
        with self._lock:
            handle = self._handles.get(camera_id)
            if handle:
                handle.last_heartbeat = time.time()

    def shutdown(self) -> None:
        """Kill every running ffmpeg (call on Django shutdown if needed)."""
        with self._lock:
            handles = list(self._handles.values())
            self._handles.clear()
        for h in handles:
            _kill(h.process)

    # ------------------------------------------------------------------
    # Internals
    # ------------------------------------------------------------------

    def _status_payload(self, camera: Camera, handle: StreamHandle) -> dict:
        playlist = handle.output_dir / "index.m3u8"
        if playlist.exists() and playlist.stat().st_size > 0:
            status = "running"
        else:
            status = "starting"
        return {
            "status": status,
            "hls_url": _playlist_url(camera.id),
            "started_at": handle.started_at,
            "uptime": round(time.time() - handle.started_at, 1),
        }

    def _ensure_reaper(self) -> None:
        if self._reaper_started:
            return
        self._reaper_started = True
        thread = threading.Thread(
            target=self._reap_loop, name="stream-reaper", daemon=True
        )
        thread.start()

    def _reap_loop(self) -> None:
        while True:
            time.sleep(15)
            if IDLE_TIMEOUT_SECONDS <= 0:
                continue
            now = time.time()
            to_kill: list[StreamHandle] = []
            with self._lock:
                for cam_id, handle in list(self._handles.items()):
                    if not handle.is_running():
                        self._handles.pop(cam_id, None)
                        continue
                    if now - handle.last_heartbeat > IDLE_TIMEOUT_SECONDS:
                        self._handles.pop(cam_id, None)
                        to_kill.append(handle)
            for handle in to_kill:
                logger.info(
                    "Reaping idle stream for camera %s (no heartbeat for %ss)",
                    handle.camera_id,
                    IDLE_TIMEOUT_SECONDS,
                )
                _kill(handle.process)


# ----------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------

def _ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def _stream_dir(camera_id: int) -> Path:
    base = Path(settings.MEDIA_ROOT) / "streams" / str(camera_id)
    base.mkdir(parents=True, exist_ok=True)
    return base


def _playlist_url(camera_id: int) -> str:
    return f"{settings.MEDIA_URL}streams/{camera_id}/index.m3u8"


def _reset_dir(path: Path) -> None:
    for entry in path.glob("*"):
        try:
            entry.unlink()
        except Exception:  # pragma: no cover
            pass


def _embed_credentials(url: str, username: str, password: str) -> str:
    if not username and not password:
        return url
    parsed = urlparse(url)
    if parsed.username or parsed.password:
        return url
    creds = f"{quote(username, safe='')}:{quote(password, safe='')}"
    netloc = f"{creds}@{parsed.hostname or ''}"
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    return urlunparse(parsed._replace(netloc=netloc))


def _build_ffmpeg_command(camera: Camera, output_dir: Path) -> list[str]:
    src = _embed_credentials(camera.url, camera.username, camera.password)
    playlist = str(output_dir / "index.m3u8")
    segment_pattern = str(output_dir / "seg_%05d.ts")
    return [
        "ffmpeg",
        "-loglevel", "warning",
        "-rtsp_transport", "tcp",
        "-fflags", "nobuffer",
        "-flags", "low_delay",
        "-i", src,
        "-vf", "scale=1280:-2",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-tune", "zerolatency",
        "-pix_fmt", "yuv420p",
        "-g", "30",
        "-sc_threshold", "0",
        "-an",
        "-f", "hls",
        "-hls_time", str(HLS_SEGMENT_DURATION),
        "-hls_list_size", str(HLS_PLAYLIST_SIZE),
        "-hls_flags", "delete_segments+append_list+independent_segments",
        "-hls_segment_filename", segment_pattern,
        playlist,
    ]


def _subprocess_flags() -> int:
    if os.name == "nt":
        return getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    return 0


def _kill(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    try:
        if os.name == "nt":
            process.send_signal(signal.CTRL_BREAK_EVENT)  # type: ignore[attr-defined]
        else:
            process.terminate()
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=2)
    except Exception:  # pragma: no cover
        try:
            process.kill()
        except Exception:
            pass


stream_manager = StreamManager()
