"""Public face authentication endpoints."""

from __future__ import annotations

from typing import List, Optional

import numpy as np
from django.conf import settings
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.serializers import UserSerializer

from .models import FaceEmbedding
from .serializers import (
    FaceLoginSerializer,
    RegisterFaceSerializer,
    VerifyIdentitySerializer,
)
from .services import resolve_identifier


def _ml_ready() -> bool:
    """InsightFace loads lazily inside FaceRecognizer — probe imports here."""
    try:
        import cv2  # noqa: F401
        from insightface.app import FaceAnalysis  # noqa: F401
    except ImportError:
        return False
    return True


def _ml_unavailable_response():
    return Response(
        {
            "detail": (
                "ML dependencies not installed on the server. "
                "Run: pip install -r requirements-ml.txt"
            )
        },
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def _decode_image(file) -> Optional[np.ndarray]:
    import cv2

    arr = np.asarray(bytearray(file.read()), dtype=np.uint8)
    file.seek(0)
    return cv2.imdecode(arr, cv2.IMREAD_COLOR)


class VerifyIdentityView(APIView):
    """
    Public: the student/teacher types their roll number (or employee ID)
    before registering their face. We tell them whether the ID exists,
    show their name/dept, and flag whether a face is already enrolled.
    """

    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request):
        serializer = VerifyIdentitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        identity = resolve_identifier(serializer.validated_data["identifier"])
        if identity is None:
            return Response(
                {"detail": "This roll number / employee ID is not registered. Please contact your admin."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            {
                "kind": identity.kind,
                "identifier": identity.identifier,
                "display_name": identity.display_name,
                "department": identity.department,
                "is_face_enrolled": identity.is_face_enrolled,
            }
        )


class RegisterFaceView(APIView):
    """
    Public: enroll face embeddings for an already-created student/teacher.
    The user is identified by their roll number / employee ID (not password).
    """

    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request):
        if not _ml_ready():
            return _ml_unavailable_response()

        serializer = RegisterFaceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        identity = resolve_identifier(serializer.validated_data["identifier"])
        if identity is None:
            return Response(
                {"detail": "This roll number / employee ID is not registered."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if identity.is_face_enrolled:
            return Response(
                {
                    "detail": (
                        "A face has already been registered for this ID. "
                        "Contact admin to re-enroll."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        from apps.monitoring.ml.face_recognizer import get_face_recognizer

        recognizer = get_face_recognizer()

        created: list[FaceEmbedding] = []
        skipped: list[str] = []

        for image in serializer.validated_data["images"]:
            img = _decode_image(image)
            if img is None:
                skipped.append(f"{image.name}: could not decode")
                continue

            embedding = recognizer.extract_embedding(img)
            if embedding is None:
                skipped.append(f"{image.name}: no face detected")
                continue

            fe = FaceEmbedding(
                user=identity.user,
                source_image=image,
                model_name=settings.INSIGHTFACE_MODEL,
            )
            fe.set_vector(embedding)
            fe.save()
            created.append(fe)

        if not created:
            return Response(
                {
                    "detail": "No usable faces were detected. Please try again with clearer photos.",
                    "skipped": skipped,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": f"Face registered successfully ({len(created)} samples).",
                "enrolled_count": len(created),
                "skipped": skipped,
                "identifier": identity.identifier,
                "kind": identity.kind,
            },
            status=status.HTTP_201_CREATED,
        )


class FaceLoginView(APIView):
    """
    Public: match a submitted face against all enrolled FaceEmbeddings.
    On match, issue JWT tokens (same shape as /auth/login/).
    """

    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request):
        if not _ml_ready():
            return _ml_unavailable_response()

        serializer = FaceLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        img = _decode_image(serializer.validated_data["image"])
        if img is None:
            return Response(
                {"detail": "Could not decode image."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.monitoring.ml.face_recognizer import get_face_recognizer

        recognizer = get_face_recognizer()

        query = recognizer.extract_embedding(img)
        if query is None:
            return Response(
                {"detail": "No face detected. Look directly at the camera and try again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        embeddings = list(FaceEmbedding.objects.select_related("user").all())
        if not embeddings:
            return Response(
                {"detail": "No faces have been enrolled yet."},
                status=status.HTTP_404_NOT_FOUND,
            )

        gallery = np.stack([fe.get_vector() for fe in embeddings]).astype(np.float32)
        user_ids: List[int] = [fe.user_id for fe in embeddings]

        match = recognizer.match(query, gallery, user_ids)
        if match is None:
            return Response(
                {"detail": "Face not recognized. Please register first or try again."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        from django.contrib.auth import get_user_model

        User = get_user_model()
        user = User.objects.filter(id=match.user_id).first()
        if user is None or not user.is_active:
            return Response(
                {"detail": "Matched user is inactive."},
                status=status.HTTP_403_FORBIDDEN,
            )

        refresh = RefreshToken.for_user(user)
        refresh["role"] = user.role
        refresh["email"] = user.email

        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserSerializer(user).data,
                "match_score": round(match.score, 4),
            }
        )
