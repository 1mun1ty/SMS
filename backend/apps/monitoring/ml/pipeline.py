"""
High-level detection pipeline combining:
  1. YOLOv8 person/body detection
  2. InsightFace face detection + recognition (ArcFace embeddings)
  3. Cosine-similarity match against enrolled students

Designed to be called from API views, Celery tasks, or a WebSocket
consumer for live streams.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional

import numpy as np

from apps.face_auth.models import FaceEmbedding

from .body_detector import BodyDetection, get_body_detector
from .face_recognizer import FaceDetection, FaceMatch, get_face_recognizer


@dataclass
class PipelineResult:
    bodies: List[BodyDetection] = field(default_factory=list)
    faces: List[FaceDetection] = field(default_factory=list)
    matches: List[Optional[FaceMatch]] = field(default_factory=list)

    def to_dict(self, user_directory: Optional[Dict[int, dict]] = None) -> dict:
        user_directory = user_directory or {}
        return {
            "bodies": [asdict(b) for b in self.bodies],
            "faces": [
                {
                    "x1": f.x1,
                    "y1": f.y1,
                    "x2": f.x2,
                    "y2": f.y2,
                    "confidence": f.confidence,
                }
                for f in self.faces
            ],
            "matches": [
                None
                if m is None
                else {
                    "user_id": m.user_id,
                    "score": m.score,
                    "user": user_directory.get(m.user_id),
                }
                for m in self.matches
            ],
        }

    def matched_user_ids(self) -> list[int]:
        return [m.user_id for m in self.matches if m is not None]


def _load_gallery() -> tuple[np.ndarray, list[int]]:
    """Load all enrolled face embeddings into a single numpy matrix.
    Returns (N x 512 vectors, list of user IDs)."""
    qs = FaceEmbedding.objects.select_related("user").all()
    vectors: list[np.ndarray] = []
    user_ids: list[int] = []
    for fe in qs:
        vectors.append(fe.get_vector())
        user_ids.append(fe.user_id)
    if not vectors:
        return np.zeros((0, 512), dtype=np.float32), []
    return np.stack(vectors).astype(np.float32), user_ids


def analyze_frame(image: np.ndarray, match_faces: bool = True) -> PipelineResult:
    """
    Run the full detection pipeline on a single BGR frame.

    Parameters
    ----------
    image: BGR numpy array (H, W, 3)
    match_faces: if True, run face recognition against enrolled students
    """
    body_detector = get_body_detector()
    face_recognizer = get_face_recognizer()

    bodies = body_detector.detect(image)
    faces = face_recognizer.detect(image)

    matches: list[Optional[FaceMatch]] = []
    if match_faces and faces:
        gallery, user_ids = _load_gallery()
        if gallery.shape[0] > 0:
            for face in faces:
                matches.append(
                    face_recognizer.match(face.embedding, gallery, user_ids)
                )
        else:
            matches = [None] * len(faces)
    else:
        matches = [None] * len(faces)

    return PipelineResult(bodies=bodies, faces=faces, matches=matches)
