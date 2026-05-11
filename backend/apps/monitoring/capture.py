"""
Server-side frame capture for non-webcam cameras.

Browser <img>/<video> elements pull MJPEG / HLS streams directly, but
extracting raw pixels via a <canvas> is blocked by CORS on virtually
every IP camera. So the inference path goes through the server instead:

  1. Frontend POSTs to /cameras/{id}/analyze-frame/
  2. CaptureManager fetches the most recent frame from the camera using
     the appropriate transport:
        - MJPEG  -> a long-lived HTTP "multipart/x-mixed-replace" stream
                    parsed by hand with `requests` + `cv2.imdecode`.
                    (cv2.VideoCapture is unreliable for HTTP MJPEG on
                    Windows because OpenCV's default backend doesn't
                    speak multipart over HTTP.)
        - RTSP   -> cv2.VideoCapture(CAP_FFMPEG)
        - SNAP   -> a single HTTP GET per request.
  3. The frame is fed into the existing YOLO + InsightFace pipeline and
     the result is returned (and optionally persisted).

A background reaper closes captures / connections that haven't been
touched recently.
"""

from __future__ import annotations

import logging
import os
import socket
import threading
import time
from dataclasses import dataclass
from typing import Iterator, Optional
from urllib.parse import quote, urlparse, urlunparse

import numpy as np

from .models import Camera, CameraSourceType

logger = logging.getLogger(__name__)


def server_transport_for_camera(camera: Camera) -> CameraSourceType | None:
    """
    How the server can pull pixels for ML/surveillance.

    ``source_type=webcam`` usually means browser-only, but teachers sometimes pick
    "webcam" while pasting an IP Webcam / CCTV URL. If ``url`` looks like RTSP or
    HTTP(S), infer MJPEG / snapshot / RTSP so Live Monitor and face attendance
    use the same backend path as a correctly typed camera.
    """
    url = (camera.url or "").strip()
    raw = camera.source_type
    try:
        st = CameraSourceType(raw) if not isinstance(raw, CameraSourceType) else raw
    except ValueError:
        return None

    if st == CameraSourceType.WEBCAM:
        if not url:
            return None
        lu = url.lower()
        if lu.startswith(("rtsp://", "rtsps://")):
            return CameraSourceType.RTSP
        if lu.startswith(("http://", "https://")):
            snap_hints = (
                "/shot.jpg",
                "/photo.jpg",
                "/snapshot",
                "/still.jpg",
                "/capture",
                "/image.jpg",
                "/img.jpg",
                "action=snapshot",
                "snapshot.jpg",
                "/jpeg",
                "/jpg?",
            )
            if any(h in lu for h in snap_hints):
                return CameraSourceType.SNAPSHOT
            return CameraSourceType.MJPEG
        return None

    if st == CameraSourceType.RTSP:
        return CameraSourceType.RTSP if url else None
    if st in (CameraSourceType.MJPEG, CameraSourceType.SNAPSHOT):
        return st if url else None
    return None


CAPTURE_IDLE_TIMEOUT = int(os.environ.get("CAPTURE_IDLE_TIMEOUT_SECONDS", "0"))  # seconds before an unused capture is released (0 = never)
# Smaller reads assemble MJPEG JPEG boundaries sooner (lower latency vs 16–64KiB).
MJPEG_READ_CHUNK = int(os.environ.get("MJPEG_READ_CHUNK_BYTES", "4096"))
SNAPSHOT_TIMEOUT = 6          # HTTP timeout for snapshot URLs
TCP_PROBE_TIMEOUT = 2.0       # quick reachability check before cv2.VideoCapture
UNREACHABLE_BACKOFF = 8.0     # how long to remember an unreachable host

# Tell FFmpeg (RTSP / HTTP) to fail fast instead of blocking for ~30s when a
# camera is offline. timeout / stimeout are in microseconds.
os.environ.setdefault(
    "OPENCV_FFMPEG_CAPTURE_OPTIONS",
    "rtsp_transport;tcp|stimeout;5000000|timeout;5000000",
)


@dataclass
class CaptureHandle:
    """
    A reusable capture for one camera.

    For RTSP, ``cap`` is a ``cv2.VideoCapture`` and ``mjpeg`` is None.
    For MJPEG, ``cap`` is None and ``mjpeg`` holds the long-lived HTTP
    streaming response + a JPEG-frame iterator.
    """

    camera_id: int
    last_used: float
    cap: object = None  # cv2.VideoCapture for RTSP
    mjpeg: Optional["MjpegStream"] = None
    failure_count: int = 0


@dataclass
class MjpegStream:
    """
    An open multipart/x-mixed-replace HTTP stream.

    Important: We keep only the most recent JPEG in memory.
    If the worker is slower than the camera's MJPEG rate, older frames are
    dropped so detection stays as close to real-time as possible.
    """

    response: object  # requests.Response
    _thread: Optional[threading.Thread] = None
    _stop: Optional[threading.Event] = None
    _lock: Optional[threading.Lock] = None
    _latest: Optional[bytes] = None
    _latest_at: float = 0.0

    def start(self) -> "MjpegStream":
        if self._thread is not None:
            return self
        self._stop = threading.Event()
        self._lock = threading.Lock()

        iterator = _iter_mjpeg_frames(self.response)

        def _run() -> None:
            try:
                for jpeg in iterator:
                    if self._stop and self._stop.is_set():
                        break
                    if not jpeg:
                        continue
                    if self._lock:
                        with self._lock:
                            self._latest = jpeg
                            self._latest_at = time.time()
            except Exception:
                # Stream errors are handled on next grab (no new frames).
                return

        t = threading.Thread(
            target=_run,
            name="mjpeg-reader",
            daemon=True,
        )
        self._thread = t
        t.start()
        return self

    def get_latest(self, timeout: float = 0.25) -> Optional[bytes]:
        """
        Return the most recent JPEG frame seen.
        Waits briefly for the first frame after opening.
        """
        deadline = time.time() + max(0.0, timeout)
        while True:
            if self._lock:
                with self._lock:
                    if self._latest is not None:
                        return self._latest
            if time.time() >= deadline:
                return None
            time.sleep(0.01)

    def close(self) -> None:
        if self._stop:
            self._stop.set()
        try:
            self.response.close()
        except Exception:  # pragma: no cover
            pass


class CaptureManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._handles: dict[int, CaptureHandle] = {}
        self._reaper_started = False
        # camera_id -> unix-ts when the recent unreachable-mark expires
        self._unreachable_until: dict[int, float] = {}
        # camera_id -> human-readable reason a frame couldn't be grabbed
        self._last_error: dict[int, str] = {}

    def grab(self, camera: Camera) -> Optional[np.ndarray]:
        """Grab one BGR frame from the camera, or None on failure."""
        eff = server_transport_for_camera(camera)
        if eff == CameraSourceType.SNAPSHOT:
            return _fetch_snapshot(camera, self._record_error)

        if eff == CameraSourceType.MJPEG:
            return self._grab_mjpeg(camera)

        if eff == CameraSourceType.RTSP:
            return self._grab_rtsp(camera)

        return None

    def last_error(self, camera_id: int) -> Optional[str]:
        """Return the most recent failure reason for a camera, if any."""
        return self._last_error.get(camera_id)

    def _record_error(self, camera_id: int, message: str) -> None:
        with self._lock:
            self._last_error[camera_id] = message

    def _clear_error(self, camera_id: int) -> None:
        with self._lock:
            self._last_error.pop(camera_id, None)

    def release(self, camera_id: int) -> None:
        with self._lock:
            handle = self._handles.pop(camera_id, None)
        if handle is not None:
            _close_handle(handle)

    def shutdown(self) -> None:
        with self._lock:
            handles = list(self._handles.values())
            self._handles.clear()
        for h in handles:
            _close_handle(h)

    # ------------------------------------------------------------------
    # MJPEG (HTTP multipart) — works reliably cross-platform
    # ------------------------------------------------------------------

    def _grab_mjpeg(self, camera: Camera) -> Optional[np.ndarray]:
        try:
            import cv2
        except ImportError:
            logger.error("opencv-python not installed; cannot decode MJPEG frames")
            return None

        stream = self._get_or_open_mjpeg(camera)
        if stream is None:
            return None

        try:
            jpeg_bytes = stream.get_latest()
        except Exception as exc:  # broken stream / network blip
            logger.info("MJPEG stream for camera %s broke: %s", camera.id, exc)
            self._drop_handle(camera.id)
            return None

        if not jpeg_bytes:
            self._mark_failure(camera.id)
            return None

        data = np.frombuffer(jpeg_bytes, dtype=np.uint8)
        frame = cv2.imdecode(data, cv2.IMREAD_COLOR)
        if frame is None:
            self._mark_failure(camera.id)
            self._record_error(camera.id, "Received malformed JPEG frame.")
            return None

        self._clear_error(camera.id)
        with self._lock:
            handle = self._handles.get(camera.id)
            if handle:
                handle.last_used = time.time()
                handle.failure_count = 0
        return frame

    def _get_or_open_mjpeg(self, camera: Camera) -> Optional[MjpegStream]:
        with self._lock:
            handle = self._handles.get(camera.id)
            if handle is not None and handle.mjpeg is not None:
                return handle.mjpeg
            block_until = self._unreachable_until.get(camera.id, 0.0)
            if time.time() < block_until:
                return None

        if not _tcp_reachable(camera.url):
            logger.info(
                "Camera %s host unreachable (%s) — skipping MJPEG open",
                camera.id,
                camera.url,
            )
            self._record_error(
                camera.id,
                f"Cannot reach {urlparse(camera.url).hostname or camera.url}. "
                "Check phone is on the same Wi‑Fi and the IP Webcam app is running.",
            )
            with self._lock:
                self._unreachable_until[camera.id] = time.time() + UNREACHABLE_BACKOFF
            return None

        try:
            import requests
        except ImportError:
            logger.error("requests not installed; cannot open MJPEG stream")
            self._record_error(camera.id, "Server missing 'requests' package.")
            return None

        url = _embed_credentials(camera.url, camera.username, camera.password)
        auth = None
        if camera.username and "@" not in (urlparse(camera.url).netloc or ""):
            auth = (camera.username, camera.password)

        try:
            response = requests.get(
                url,
                stream=True,
                timeout=(3, 10),  # (connect, read)
                auth=auth,
                headers={"Accept": "multipart/x-mixed-replace,image/jpeg,*/*"},
            )
            if (
                response.status_code == 401
                and auth is not None
                and "digest" in (response.headers.get("WWW-Authenticate") or "").lower()
            ):
                # Many IP Webcam builds use HTTP Digest auth (browser supports it;
                # requests needs HTTPDigestAuth explicitly).
                response.close()
                from requests.auth import HTTPDigestAuth

                response = requests.get(
                    url,
                    stream=True,
                    timeout=(3, 10),
                    auth=HTTPDigestAuth(camera.username, camera.password),
                    headers={"Accept": "multipart/x-mixed-replace,image/jpeg,*/*"},
                )
            response.raise_for_status()
        except Exception as exc:
            logger.warning("Could not open MJPEG stream for camera %s: %s", camera.id, exc)
            self._record_error(camera.id, _humanize_http_error(exc, camera))
            with self._lock:
                self._unreachable_until[camera.id] = time.time() + UNREACHABLE_BACKOFF
            return None

        ctype = (response.headers.get("Content-Type") or "").lower()
        if "image/jpeg" in ctype and "multipart" not in ctype:
            # Server returned a single JPEG (i.e. it's actually a snapshot URL).
            # Fall back to a per-request fetch -- close this stream.
            try:
                response.close()
            except Exception:
                pass
            logger.info(
                "Camera %s URL returned a single JPEG, treating as snapshot.",
                camera.id,
            )
            # Don't cache anything; _fetch_snapshot will be called on next grab
            # via a special-case below.
            with self._lock:
                self._handles[camera.id] = CaptureHandle(
                    camera_id=camera.id,
                    last_used=time.time(),
                    mjpeg=None,
                )
            return None

        stream = MjpegStream(response=response).start()
        with self._lock:
            self._handles[camera.id] = CaptureHandle(
                camera_id=camera.id,
                last_used=time.time(),
                mjpeg=stream,
            )
            self._ensure_reaper()
        return stream

    # ------------------------------------------------------------------
    # RTSP — cv2.VideoCapture(CAP_FFMPEG)
    # ------------------------------------------------------------------

    def _grab_rtsp(self, camera: Camera) -> Optional[np.ndarray]:
        try:
            import cv2
        except ImportError:
            logger.error("opencv-python not installed; cannot capture frames")
            return None

        cap = self._get_or_open_rtsp(camera, cv2)
        if cap is None:
            return None

        # Drain buffered frames so OpenCV serves the freshest picture (phones/NVRs buffer).
        _drain = int(os.environ.get("RTSP_DRAIN_FRAMES", "5"))
        for _ in range(max(1, _drain)):
            cap.grab()

        ok, frame = cap.read()
        if not ok or frame is None:
            self._mark_failure(camera.id, drop_after=3)
            self._record_error(camera.id, "RTSP stream stopped delivering frames.")
            return None

        self._clear_error(camera.id)
        with self._lock:
            handle = self._handles.get(camera.id)
            if handle:
                handle.last_used = time.time()
                handle.failure_count = 0
        return frame

    def _get_or_open_rtsp(self, camera: Camera, cv2_module) -> Optional[object]:
        with self._lock:
            handle = self._handles.get(camera.id)
            if handle is not None and handle.cap is not None:
                return handle.cap
            block_until = self._unreachable_until.get(camera.id, 0.0)
            if time.time() < block_until:
                return None

        if not _tcp_reachable(camera.url):
            logger.info(
                "Camera %s host unreachable (%s) — skipping VideoCapture",
                camera.id,
                camera.url,
            )
            self._record_error(
                camera.id,
                f"Cannot reach {urlparse(camera.url).hostname or camera.url}.",
            )
            with self._lock:
                self._unreachable_until[camera.id] = time.time() + UNREACHABLE_BACKOFF
            return None

        url = _embed_credentials(camera.url, camera.username, camera.password)
        try:
            cap = cv2_module.VideoCapture(url, cv2_module.CAP_FFMPEG)
        except Exception:  # pragma: no cover
            logger.exception("Failed to open VideoCapture for camera %s", camera.id)
            self._record_error(camera.id, "FFmpeg failed to open the RTSP stream.")
            with self._lock:
                self._unreachable_until[camera.id] = time.time() + UNREACHABLE_BACKOFF
            return None

        if not cap.isOpened():
            logger.warning("Could not open camera %s url=%s", camera.id, camera.url)
            self._record_error(
                camera.id,
                "FFmpeg could not open the RTSP stream — check the URL & credentials.",
            )
            try:
                cap.release()
            except Exception:
                pass
            with self._lock:
                self._unreachable_until[camera.id] = time.time() + UNREACHABLE_BACKOFF
            return None

        try:
            cap.set(cv2_module.CAP_PROP_BUFFERSIZE, 1)
        except Exception:
            pass

        with self._lock:
            self._handles[camera.id] = CaptureHandle(
                camera_id=camera.id,
                last_used=time.time(),
                cap=cap,
            )
            self._ensure_reaper()
        return cap

    # ------------------------------------------------------------------

    def _mark_failure(self, camera_id: int, drop_after: int = 3) -> None:
        with self._lock:
            handle = self._handles.get(camera_id)
            if not handle:
                return
            handle.failure_count += 1
            if handle.failure_count > drop_after:
                self._handles.pop(camera_id, None)
                _close_handle(handle)

    def _drop_handle(self, camera_id: int) -> None:
        with self._lock:
            handle = self._handles.pop(camera_id, None)
        if handle is not None:
            _close_handle(handle)

    def _ensure_reaper(self) -> None:
        if self._reaper_started:
            return
        self._reaper_started = True
        thread = threading.Thread(
            target=self._reap_loop, name="capture-reaper", daemon=True
        )
        thread.start()

    def _reap_loop(self) -> None:
        while True:
            time.sleep(20)
            if CAPTURE_IDLE_TIMEOUT <= 0:
                continue
            now = time.time()
            to_release: list[CaptureHandle] = []
            with self._lock:
                for cam_id, h in list(self._handles.items()):
                    if now - h.last_used > CAPTURE_IDLE_TIMEOUT:
                        self._handles.pop(cam_id, None)
                        to_release.append(h)
            for h in to_release:
                logger.info("Releasing idle capture for camera %s", h.camera_id)
                _close_handle(h)


# ----------------------------------------------------------------------

def _fetch_snapshot(camera: Camera, record_error=None) -> Optional[np.ndarray]:
    try:
        import cv2
        import requests
    except ImportError:
        logger.error("Missing requests / opencv for snapshot fetch")
        if record_error:
            record_error(camera.id, "Server missing 'requests' or OpenCV.")
        return None

    if not _tcp_reachable(camera.url):
        logger.info("Snapshot host unreachable for camera %s (%s)", camera.id, camera.url)
        if record_error:
            record_error(
                camera.id,
                f"Cannot reach {urlparse(camera.url).hostname or camera.url}.",
            )
        return None

    auth = None
    if camera.username:
        auth = (camera.username, camera.password)
    try:
        resp = requests.get(camera.url, timeout=SNAPSHOT_TIMEOUT, auth=auth, stream=True)
        if (
            resp.status_code == 401
            and auth is not None
            and "digest" in (resp.headers.get("WWW-Authenticate") or "").lower()
        ):
            resp.close()
            from requests.auth import HTTPDigestAuth

            resp = requests.get(
                camera.url,
                timeout=SNAPSHOT_TIMEOUT,
                auth=HTTPDigestAuth(camera.username, camera.password),
                stream=True,
            )
        resp.raise_for_status()
        data = np.frombuffer(resp.content, dtype=np.uint8)
        frame = cv2.imdecode(data, cv2.IMREAD_COLOR)
        if frame is None and record_error:
            record_error(camera.id, "Snapshot URL returned data that wasn't a JPEG.")
        elif record_error:
            record_error(camera.id, "")
        return frame
    except Exception as exc:
        logger.warning("Snapshot fetch failed for camera %s: %s", camera.id, exc)
        if record_error:
            record_error(camera.id, _humanize_http_error(exc, camera))
        return None


def _tcp_reachable(url: str) -> bool:
    """Quick socket probe of host:port. Avoids 30s cv2/HTTP hangs on dead URLs."""
    if not url:
        return False
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    host = parsed.hostname
    if not host:
        return False
    port = parsed.port
    if port is None:
        scheme = (parsed.scheme or "").lower()
        port = {"http": 80, "https": 443, "rtsp": 554, "rtsps": 322}.get(scheme, 80)
    try:
        with socket.create_connection((host, port), timeout=TCP_PROBE_TIMEOUT):
            return True
    except OSError:
        return False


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


def _humanize_http_error(exc: Exception, camera: Camera) -> str:
    """Translate ``requests`` / network exceptions into user-actionable text."""
    text = str(exc)
    low = text.lower()
    if "401" in low or "unauthorized" in low:
        if not camera.username:
            return (
                "Camera requires authentication (HTTP 401). Click ⋮ → Edit camera "
                "and fill in the Username and Password from the IP Webcam app — "
                "or disable login in the app."
            )
        return (
            "Camera rejected the saved credentials (HTTP 401). "
            "Double-check the Username and Password."
        )
    if "403" in low or "forbidden" in low:
        return "Camera refused the request (HTTP 403)."
    if "404" in low or "not found" in low:
        return "Camera URL not found (HTTP 404). Make sure the path ends with /video."
    if "timed out" in low or "timeout" in low:
        return "Camera did not respond in time. Is the phone awake and connected to Wi‑Fi?"
    if "connection" in low and ("refused" in low or "reset" in low):
        return f"Connection refused by {urlparse(camera.url).hostname or camera.url}."
    if "name or service not known" in low or "getaddrinfo" in low or "no address" in low:
        return f"Cannot resolve hostname {urlparse(camera.url).hostname or camera.url}."
    return f"Could not open stream: {text}"


def _close_handle(handle: CaptureHandle) -> None:
    """Release whatever resource a CaptureHandle owns (cv2 cap or HTTP stream)."""
    if handle.cap is not None:
        try:
            handle.cap.release()
        except Exception:  # pragma: no cover
            pass
    if handle.mjpeg is not None:
        try:
            handle.mjpeg.close()
        except Exception:  # pragma: no cover
            pass


def _iter_mjpeg_frames(response) -> Iterator[bytes]:
    """
    Yield successive JPEG frames from a multipart/x-mixed-replace HTTP
    stream by scanning for the JPEG SOI (``\\xff\\xd8``) and EOI
    (``\\xff\\xd9``) markers.

    Works for the IP Webcam Android app, DroidCam, Iriun, ESP32-CAM, and
    every other MJPEG source we've tested -- including ones that send
    inconsistent multipart boundaries.
    """
    buf = bytearray()
    SOI = b"\xff\xd8"
    EOI = b"\xff\xd9"
    MAX_BUF = 6 * 1024 * 1024  # 6 MB safety cap per scan window
    try:
        for chunk in response.iter_content(chunk_size=MJPEG_READ_CHUNK):
            if not chunk:
                continue
            buf.extend(chunk)
            if len(buf) > MAX_BUF:
                # Garbage between frames; reset to avoid unbounded growth.
                soi = buf.rfind(SOI)
                if soi == -1:
                    buf.clear()
                else:
                    del buf[:soi]
            while True:
                start = buf.find(SOI)
                if start == -1:
                    break
                end = buf.find(EOI, start + 2)
                if end == -1:
                    if start > 0:
                        del buf[:start]
                    break
                jpeg = bytes(buf[start : end + 2])
                del buf[: end + 2]
                yield jpeg
    finally:
        try:
            response.close()
        except Exception:
            pass


capture_manager = CaptureManager()
