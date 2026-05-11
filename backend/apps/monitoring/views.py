from __future__ import annotations

import os
from datetime import date
from typing import Iterable
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import numpy as np
from django.contrib.auth import get_user_model
from django.http import HttpResponse, StreamingHttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.permissions import IsAdminOrTeacher
from apps.students.models import Student

from .models import (
    Camera,
    Detection,
    MonitoringSession,
    SessionStatus,
    SessionType,
    UnknownIncident,
)
from .serializers import (
    AnalyzeImageSerializer,
    LandingPreviewAnalyzeSerializer,
    CameraSerializer,
    DetectionSerializer,
    MonitoringSessionSerializer,
    UnknownIncidentCreateSerializer,
    UnknownIncidentSerializer,
)
from .capture import capture_manager
from .streaming import stream_manager


User = get_user_model()


UNKNOWN_REPORT_MAX_MATCH = float(
    __import__("os").environ.get("UNKNOWN_REPORT_MAX_MATCH", "0.25")
)

def _build_annotated_jpeg(image_bytes: bytes, payload: dict) -> bytes | None:
    try:
        from io import BytesIO

        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return None

    try:
        im = Image.open(BytesIO(image_bytes)).convert("RGB")
    except Exception:
        return None

    draw = ImageDraw.Draw(im)
    faces = payload.get("faces") or []
    bodies = payload.get("bodies") or []
    matches = payload.get("matches") or []

    # Best-effort font (Pillow default if truetype unavailable).
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None

    def box(b, outline):
        x1 = int(max(0, b.get("x1", 0)))
        y1 = int(max(0, b.get("y1", 0)))
        x2 = int(max(0, b.get("x2", 0)))
        y2 = int(max(0, b.get("y2", 0)))
        draw.rectangle([x1, y1, x2, y2], outline=outline, width=3)
        return x1, y1, x2, y2

    # Bodies in orange.
    for b in bodies:
        x1, y1, *_ = box(b, outline=(255, 179, 0))
        conf = b.get("confidence")
        label = f"BODY {conf:.2f}" if isinstance(conf, (int, float)) else "BODY"
        draw.text((x1 + 4, max(0, y1 - 14)), label, fill=(255, 179, 0), font=font)

    # Faces: green for confident match, red for unknown/low score.
    for i, f in enumerate(faces):
        m = matches[i] if i < len(matches) else None
        score = (m or {}).get("score") if isinstance(m, dict) else None
        user = (m or {}).get("user") if isinstance(m, dict) else None
        is_unknown = (not user) or (isinstance(score, (int, float)) and float(score) < UNKNOWN_REPORT_MAX_MATCH)
        color = (255, 59, 59) if is_unknown else (0, 230, 118)
        x1, y1, *_ = box(f, outline=color)
        who = "UNKNOWN"
        if isinstance(user, dict):
            who = (user.get("display_name") or user.get("email") or "MATCH").strip()
        if isinstance(score, (int, float)):
            label = f"{who} {float(score)*100:.0f}%"
        else:
            label = who
        draw.text((x1 + 4, max(0, y1 - 14)), label, fill=color, font=font)

    out = BytesIO()
    im.save(out, format="JPEG", quality=88, optimize=True)
    return out.getvalue()


def _user_for_camera_preview(request):
    if getattr(request, "user", None) and request.user.is_authenticated:
        u = request.user
    else:
        u = None
        if request.META.get("HTTP_AUTHORIZATION", "").startswith("Bearer "):
            try:
                out = JWTAuthentication().authenticate(request)
                if out:
                    u = out[0]
            except Exception:  # noqa: BLE001
                u = None
        if u is None:
            raw = (getattr(request, "query_params", request.GET).get("access", "") or "").strip()
            if raw:
                try:
                    t = AccessToken(raw)
                    u = User.objects.get(pk=t["user_id"])
                except (User.DoesNotExist, KeyError, TokenError, InvalidToken, TypeError, ValueError):
                    u = None
    if u is None:
        return None
    if getattr(u, "is_admin", False) or getattr(u, "is_teacher", False):
        return u
    return None


def _merge_bust_params(base_url: str, request) -> str:
    p = urlparse(base_url)
    before = {k: v[0] for k, v in parse_qs(p.query, keep_blank_values=True).items()}
    for key in ("_r", "_ts", "_t"):
        v = request.query_params.get(key)
        if v is not None and v != "":
            before[key] = v
    if not before:
        return base_url
    return urlunparse(p._replace(query=urlencode(before)))


def _build_user_directory(user_ids: Iterable[int], request=None) -> dict[int, dict]:
    """
    Given matched user IDs, return a {id: profile_payload} dict with
    enough info to power the admin's "Detected Users" sidebar — for both
    students and teachers.
    """
    unique_ids = list({uid for uid in user_ids if uid})
    if not unique_ids:
        return {}

    users = (
        User.objects.filter(id__in=unique_ids)
        .select_related("student_profile", "teacher_profile")
    )
    out: dict[int, dict] = {}
    for u in users:
        display_name = (u.get_full_name() or u.email).strip()
        avatar = None
        if u.avatar and request is not None:
            try:
                avatar = request.build_absolute_uri(u.avatar.url)
            except Exception:  # pragma: no cover
                avatar = None

        payload: dict = {
            "id": u.id,
            "role": u.role,
            "display_name": display_name,
            "email": u.email,
            "phone": u.phone,
            "avatar": avatar,
            "identifier": None,
            "department": None,
        }

        student = getattr(u, "student_profile", None)
        teacher = getattr(u, "teacher_profile", None)
        if student is not None:
            payload.update(
                {
                    "kind": "student",
                    "identifier": student.roll_number,
                    "department": student.department,
                    "program": student.program,
                    "batch_year": student.batch_year,
                    "season": student.season,
                    "semester": student.semester,
                    "address": student.address,
                    "guardian_name": student.guardian_name,
                    "guardian_phone": student.guardian_phone,
                }
            )
        elif teacher is not None:
            payload.update(
                {
                    "kind": "teacher",
                    "identifier": teacher.employee_id,
                    "department": teacher.department,
                    "designation": teacher.designation,
                    "qualification": teacher.qualification,
                    "specialization": teacher.specialization,
                    "address": teacher.address,
                }
            )
        else:
            payload["kind"] = u.role

        out[u.id] = payload
    return out


def _get_or_create_live_session(camera: Camera, request) -> MonitoringSession:
    """Reuse today's live session for a camera, or create a new one."""
    today = timezone.localdate()
    existing = (
        MonitoringSession.objects.filter(
            camera=camera,
            session_type=SessionType.LIVE,
            started_at__date=today,
            ended_at__isnull=True,
        )
        .order_by("-started_at")
        .first()
    )
    if existing:
        return existing
    return MonitoringSession.objects.create(
        title=f"Live • {camera.name} • {today.isoformat()}",
        session_type=SessionType.LIVE,
        status=SessionStatus.PROCESSING,
        camera=camera,
        started_by=request.user if request and request.user.is_authenticated else None,
    )


def _persist_detections(
    session: MonitoringSession,
    camera: Camera,
    result,
    user_directory: dict[int, dict],
    frame_number: int,
) -> None:
    """Bulk-create Detection rows for one analyzed frame."""
    rows: list[Detection] = []
    student_user_ids = {
        info["id"] for info in user_directory.values() if info.get("kind") == "student"
    }
    student_lookup = {
        s.user_id: s
        for s in Student.objects.filter(user_id__in=student_user_ids).only("id", "user_id")
    }

    for body in result.bodies:
        rows.append(
            Detection(
                session=session,
                camera=camera,
                frame_number=frame_number,
                x1=float(body.x1),
                y1=float(body.y1),
                x2=float(body.x2),
                y2=float(body.y2),
                confidence=float(body.confidence),
                detection_type="body",
            )
        )

    for face, match in zip(result.faces, result.matches):
        matched_user_id = match.user_id if match else None
        rows.append(
            Detection(
                session=session,
                camera=camera,
                frame_number=frame_number,
                x1=float(face.x1),
                y1=float(face.y1),
                x2=float(face.x2),
                y2=float(face.y2),
                confidence=float(face.confidence),
                detection_type="face",
                matched_user_id=matched_user_id,
                matched_student=(
                    student_lookup.get(matched_user_id) if matched_user_id else None
                ),
                match_score=float(match.score) if match else None,
            )
        )

    if rows:
        Detection.objects.bulk_create(rows, batch_size=200)


# ----------------------------------------------------------------------
# Camera CRUD + streaming control
# ----------------------------------------------------------------------

class CameraViewSet(viewsets.ModelViewSet):
    queryset = Camera.objects.all()
    serializer_class = CameraSerializer
    filterset_fields = ("source_type", "is_active", "detection_enabled")
    search_fields = ("name", "location")
    ordering_fields = ("name", "created_at", "updated_at")

    def get_permissions(self):
        # Teachers use live monitoring (MJPEG/RTSP), including analyze-frame,
        # start/stop stream, add/update/remove cameras.
        #
        # Special case: `camera_preview` is consumed by `<img src="...">` tags
        # (no Authorization header), so it self-authenticates via `?access=<JWT>`
        # inside `_user_for_camera_preview`.
        if self.action == "camera_preview":
            return [AllowAny()]
        if self.action == "destroy":
            return [IsAuthenticated(), IsAdminOrTeacher()]
        return [IsAuthenticated(), IsAdminOrTeacher()]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def perform_destroy(self, instance: Camera):
        stream_manager.stop(instance.id)
        try:
            from .worker import registry as detection_registry
            detection_registry.stop(instance.id)
        except Exception:
            pass
        capture_manager.release(instance.id)
        instance.delete()

    @action(detail=True, methods=["post"], url_path="start-stream")
    def start_stream(self, request, pk=None):
        camera = self.get_object()
        if camera.is_browser_native:
            return Response(
                {
                    "status": "noop",
                    "detail": "Browser-native source — no transcoding required.",
                }
            )
        return Response(stream_manager.start(camera))

    @action(detail=True, methods=["post"], url_path="stop-stream")
    def stop_stream(self, request, pk=None):
        camera = self.get_object()
        return Response(stream_manager.stop(camera.id))

    @action(detail=True, methods=["get"], url_path="stream-status")
    def stream_status(self, request, pk=None):
        camera = self.get_object()
        if camera.is_browser_native:
            return Response({"status": "browser_native"})
        return Response(stream_manager.status(camera))

    @action(detail=True, methods=["post"], url_path="heartbeat")
    def heartbeat(self, request, pk=None):
        camera = self.get_object()
        if not camera.is_browser_native:
            stream_manager.heartbeat(camera.id)
        return Response({"ok": True})

    @action(detail=True, methods=["post"], url_path="analyze-frame")
    def analyze_frame(self, request, pk=None):
        """
        Return the latest cached detection for a camera.

        The actual inference runs continuously in a per-camera background
        worker (see ``worker.py``); this endpoint simply pings the worker
        (so it stays alive) and returns its most recent result. That keeps
        the round-trip below ~5ms regardless of model latency, which lets
        the dashboard poll at ~5 Hz for smooth real-time tracking.
        """
        camera = self.get_object()
        try:
            from .ml import pipeline as _ml  # noqa: F401  (ensure ML deps loaded)
            from .worker import registry as detection_registry
        except ImportError:
            return Response(
                {
                    "detail": "ML dependencies not installed. Run: "
                              "pip install -r requirements-ml.txt"
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        from .capture import server_transport_for_camera

        if server_transport_for_camera(camera) is None:
            return Response(
                {
                    "detail": (
                        "No server-pull URL for this camera — browser webcams use "
                        "client-side capture or /analyze-image/."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        worker = detection_registry.get_or_start(camera)
        cached = worker.latest()

        if cached is None:
            # Worker just spawned — no result yet. Tell the client to keep polling.
            return Response(
                {
                    "bodies": [],
                    "faces": [],
                    "matches": [],
                    "session_id": None,
                    "camera_id": camera.id,
                    "frame_width": 0,
                    "frame_height": 0,
                    "warming_up": True,
                    "error": None,
                    "contact_hint": False,
                    "contact_alert": False,
                }
            )

        # The worker produces an already-formatted payload. Surface a
        # capture-level error as a 502 so the existing tile UI shows it.
        if cached.payload.get("error") and not cached.payload.get("bodies") and not cached.payload.get("faces"):
            return Response(
                {"detail": f"Could not read frame from {camera.name}: {cached.payload['error']}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(cached.payload)

    @action(
        detail=True,
        methods=["get"],
        url_path="camera-preview",
        # Allow <img src="..."> to hit this endpoint without headers.
        # We still enforce auth inside `_user_for_camera_preview` via either:
        # - Authorization: Bearer <JWT> (API clients), or
        # - ?access=<JWT> query param (img tags)
        permission_classes=(AllowAny,),
        authentication_classes=(),
    )
    def camera_preview(self, request, pk=None):
        """
        Proxy MJPEG or a single snapshot JPEG from the phone through the API.

        The dashboard <img> cannot use Basic Auth to the phone or the Bearer
        header to the API, so the client adds ?access=<JWT> and we attach
        saved IP Webcam credentials on the server side.
        """
        user = _user_for_camera_preview(request)
        if user is None:
            return Response(
                {
                    "detail": "Add ?access=<your JWT> for <img> tags, "
                    "or use Authorization: Bearer for API clients."
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )

        try:
            camera = self.get_queryset().get(pk=pk)
        except Camera.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)

        if not camera.url:
            return Response(
                {"detail": "No stream URL configured for this camera."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        st = (camera.source_type or "").lower()
        if st not in ("mjpeg", "snapshot"):
            return Response(
                {"detail": "Preview is only for MJPEG or snapshot sources."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from .capture import (
            SNAPSHOT_TIMEOUT,
            _embed_credentials,
            _humanize_http_error,
        )

        import requests

        parsed = urlparse(camera.url)
        auth = None
        if camera.username and "@" not in (parsed.netloc or ""):
            auth = (camera.username, camera.password)
        base = _embed_credentials(camera.url, camera.username, camera.password)
        final_url = _merge_bust_params(base, request)

        if st == "snapshot":
            try:
                r = requests.get(
                    final_url,
                    timeout=SNAPSHOT_TIMEOUT,
                    auth=auth,
                    stream=False,
                    headers={"Accept": "image/*,application/octet-stream,*/*"},
                )
                if (
                    r.status_code == 401
                    and auth is not None
                    and "digest" in (r.headers.get("WWW-Authenticate") or "").lower()
                ):
                    r.close()
                    from requests.auth import HTTPDigestAuth

                    r = requests.get(
                        final_url,
                        timeout=SNAPSHOT_TIMEOUT,
                        auth=HTTPDigestAuth(camera.username, camera.password),
                        stream=False,
                        headers={"Accept": "image/*,application/octet-stream,*/*"},
                    )
                r.raise_for_status()
            except Exception as exc:  # noqa: BLE001
                return Response(
                    {"detail": _humanize_http_error(exc, camera)},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            resp = HttpResponse(
                r.content,
                content_type=r.headers.get("Content-Type", "image/jpeg"),
            )
            resp["Cache-Control"] = "no-store"
            return resp

        try:
            r = requests.get(
                final_url,
                stream=True,
                timeout=(3, 10),
                auth=auth,
                headers={"Accept": "multipart/x-mixed-replace,image/jpeg,*/*"},
            )
            if (
                r.status_code == 401
                and auth is not None
                and "digest" in (r.headers.get("WWW-Authenticate") or "").lower()
            ):
                r.close()
                from requests.auth import HTTPDigestAuth

                r = requests.get(
                    final_url,
                    stream=True,
                    timeout=(3, 10),
                    auth=HTTPDigestAuth(camera.username, camera.password),
                    headers={"Accept": "multipart/x-mixed-replace,image/jpeg,*/*"},
                )
            r.raise_for_status()
        except Exception as exc:  # noqa: BLE001
            return Response(
                {"detail": _humanize_http_error(exc, camera)},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        content_type = r.headers.get("Content-Type", "multipart/x-mixed-replace")

        # Smaller chunks flush multipart MJPEG to the browser sooner than 64KiB
        # buffering (less visible “pile-up” lag on phone IP cams).
        _preview_chunk = int(os.environ.get("CAMERA_PREVIEW_CHUNK_BYTES", "4096"))

        def gen():
            try:
                for chunk in r.iter_content(chunk_size=_preview_chunk):
                    if chunk:
                        yield chunk
            finally:
                try:
                    r.close()
                except Exception:  # noqa: BLE001
                    pass

        out = StreamingHttpResponse(gen(), content_type=content_type)
        out["Cache-Control"] = "no-store"
        return out


# ----------------------------------------------------------------------
# Sessions / detections / analyze
# ----------------------------------------------------------------------

class MonitoringSessionViewSet(viewsets.ModelViewSet):
    queryset = MonitoringSession.objects.all()
    serializer_class = MonitoringSessionSerializer
    permission_classes = (IsAuthenticated, IsAdminOrTeacher)
    filterset_fields = ("session_type", "status", "started_by", "camera")
    search_fields = ("title",)

    def perform_create(self, serializer):
        serializer.save(started_by=self.request.user)


class DetectionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Detection.objects.select_related(
        "session", "camera", "matched_student", "matched_user"
    )
    serializer_class = DetectionSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = (
        "session",
        "camera",
        "detection_type",
        "matched_student",
        "matched_user",
    )


class UnknownIncidentViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = UnknownIncident.objects.select_related("camera", "created_by")
    serializer_class = UnknownIncidentSerializer
    permission_classes = (IsAuthenticated,)
    filterset_fields = ("camera", "created_by")
    ordering_fields = ("created_at",)

    @action(detail=False, methods=["post"], url_path="capture", parser_classes=(MultiPartParser, FormParser))
    def capture(self, request):
        """
        Capture a higher-quality snapshot for an unknown-person incident and persist a report.

        This is meant to be called only when the live result contains an unknown face/body.
        """
        try:
            import cv2
            from .ml.pipeline import analyze_frame
        except ImportError:
            return Response(
                {
                    "detail": "ML dependencies not installed. Run: "
                              "pip install -r requirements-ml.txt"
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = UnknownIncidentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        image_file = serializer.validated_data["image"]
        camera = serializer.validated_data.get("camera")

        raw_bytes = image_file.read()
        file_bytes = np.asarray(bytearray(raw_bytes), dtype=np.uint8)
        image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if image is None:
            return Response(
                {"detail": "Could not decode image."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = analyze_frame(image, match_faces=True)
        directory = _build_user_directory(result.matched_user_ids(), request)
        payload = result.to_dict(user_directory=directory)
        payload["camera_id"] = camera.id if camera else None

        # Only persist if truly unknown.
        faces = payload.get("faces") or []
        matches = payload.get("matches") or []
        bodies = payload.get("bodies") or []
        has_unmatched_or_low_face = False
        for i in range(len(faces)):
            m = matches[i] if i < len(matches) else None
            if not m or not m.get("user"):
                has_unmatched_or_low_face = True
                break
            score = m.get("score")
            if isinstance(score, (int, float)) and float(score) < UNKNOWN_REPORT_MAX_MATCH:
                has_unmatched_or_low_face = True
                break
        if not (has_unmatched_or_low_face or len(bodies) > 0):
            return Response(
                {"detail": "No unknown face/body found in this snapshot."},
                status=status.HTTP_200_OK,
            )

        inc = UnknownIncident.objects.create(
            camera=camera,
            created_by=request.user if request.user.is_authenticated else None,
            faces_count=len(faces),
            bodies_count=len(bodies),
            analysis=payload,
        )
        # Save the uploaded snapshot as evidence.
        try:
            from django.core.files.base import ContentFile

            inc.snapshot.save("unknown.jpg", ContentFile(raw_bytes), save=True)
            annotated = _build_annotated_jpeg(raw_bytes, payload)
            if annotated:
                inc.annotated_snapshot.save(
                    "unknown_annotated.jpg", ContentFile(annotated), save=True
                )
        except Exception:
            pass

        return Response(UnknownIncidentSerializer(inc, context={"request": request}).data)


class LandingPreviewAnalyzeView(APIView):
    """
    Public POST image → face boxes from the same ML pipeline as monitoring.
    No auth, no DB persistence, recognition matching disabled (detection only).
    Rate-limited via ScopedRateThrottle.
    """

    permission_classes = (AllowAny,)
    authentication_classes = ()
    parser_classes = (MultiPartParser, FormParser)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "landing_preview_analyze"

    def post(self, request):
        try:
            import cv2
            from .ml.pipeline import analyze_frame
        except ImportError:
            return Response(
                {
                    "detail": "ML dependencies not installed. Run: "
                    "pip install -r requirements-ml.txt"
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = LandingPreviewAnalyzeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        image_file = serializer.validated_data["image"]

        file_bytes = np.asarray(bytearray(image_file.read()), dtype=np.uint8)
        image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if image is None:
            return Response(
                {"detail": "Could not decode image."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        h, w = image.shape[:2]
        result = analyze_frame(image, match_faces=False)
        payload = result.to_dict(user_directory={})
        payload["session_id"] = None
        payload["camera_id"] = None
        payload["frame_width"] = int(w)
        payload["frame_height"] = int(h)
        return Response(payload)


class AnalyzeImageView(APIView):
    """
    POST an image; returns detected faces, bodies, and matched users.
    If a ``camera`` ID is provided and ``persist=true`` (default), the
    detections are written to that camera's live MonitoringSession.
    """

    permission_classes = (IsAuthenticated,)
    parser_classes = (MultiPartParser, FormParser)

    def post(self, request):
        try:
            import cv2
            from .ml.pipeline import analyze_frame
        except ImportError:
            return Response(
                {
                    "detail": "ML dependencies not installed. Run: "
                              "pip install -r requirements-ml.txt"
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = AnalyzeImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        image_file = serializer.validated_data["image"]
        match_faces = serializer.validated_data["match_faces"]
        camera = serializer.validated_data.get("camera")
        persist = serializer.validated_data.get("persist", True)

        file_bytes = np.asarray(bytearray(image_file.read()), dtype=np.uint8)
        image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if image is None:
            return Response(
                {"detail": "Could not decode image."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = analyze_frame(image, match_faces=match_faces)
        directory = _build_user_directory(result.matched_user_ids(), request)

        session_id = None
        if camera and persist and (result.bodies or result.faces):
            session = _get_or_create_live_session(camera, request)
            frame_number = session.detections.count() + 1
            _persist_detections(session, camera, result, directory, frame_number)
            session_id = session.id

        payload = result.to_dict(user_directory=directory)
        payload["session_id"] = session_id
        payload["camera_id"] = camera.id if camera else None
        return Response(payload)
