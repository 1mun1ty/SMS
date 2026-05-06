"""
Face detection + recognition via InsightFace (buffalo_l pack).

The `buffalo_l` pack ships:
    - RetinaFace detector
    - ArcFace ResNet-50 recognition head (512-d embeddings)

Embeddings are compared against enrolled `FaceEmbedding` records using
cosine similarity; a match is returned if the similarity exceeds
`settings.FACE_MATCH_THRESHOLD`.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import List, Optional

import numpy as np
from django.conf import settings


@dataclass
class FaceDetection:
    x1: float
    y1: float
    x2: float
    y2: float
    confidence: float
    embedding: np.ndarray  # 512-d float32


@dataclass
class FaceMatch:
    user_id: int
    score: float


class FaceRecognizer:
    """Wrapper around InsightFace's `FaceAnalysis` app."""

    def __init__(self, model_name: str | None = None) -> None:
        self.model_name = model_name or settings.INSIGHTFACE_MODEL
        self._app = None

    def _load(self):
        if self._app is None:
            from insightface.app import FaceAnalysis

            app = FaceAnalysis(
                name=self.model_name,
                root=str(settings.ML_MODELS_DIR.parent),
                providers=["CPUExecutionProvider"],
            )
            # ctx_id=-1 forces CPU. Change to 0 for the first GPU.
            app.prepare(ctx_id=-1, det_size=(640, 640))
            self._app = app
        return self._app

    def detect(self, image: np.ndarray) -> List[FaceDetection]:
        """Detect all faces in a BGR image and return embeddings."""
        app = self._load()
        faces = app.get(image)

        detections: List[FaceDetection] = []
        for f in faces:
            bbox = f.bbox.astype(float)
            detections.append(
                FaceDetection(
                    x1=float(bbox[0]),
                    y1=float(bbox[1]),
                    x2=float(bbox[2]),
                    y2=float(bbox[3]),
                    confidence=float(f.det_score),
                    embedding=np.asarray(f.normed_embedding, dtype=np.float32),
                )
            )
        return detections

    def extract_embedding(self, image: np.ndarray) -> Optional[np.ndarray]:
        """
        Convenience: detect the largest face in the image and return its
        embedding. Used for student enrollment.
        """
        faces = self.detect(image)
        if not faces:
            return None
        faces.sort(
            key=lambda f: (f.x2 - f.x1) * (f.y2 - f.y1),
            reverse=True,
        )
        return faces[0].embedding

    def match(
        self,
        embedding: np.ndarray,
        known_embeddings: np.ndarray,
        known_ids: List[int],
        threshold: float | None = None,
    ) -> Optional[FaceMatch]:
        """
        Match a query embedding against a gallery.

        Parameters
        ----------
        embedding: (512,) float32 array (query)
        known_embeddings: (N, 512) float32 array (gallery)
        known_ids: list of length N mapping row -> user id
        """
        if known_embeddings.size == 0:
            return None

        threshold = threshold or settings.FACE_MATCH_THRESHOLD

        query = embedding / (np.linalg.norm(embedding) + 1e-9)
        gallery = known_embeddings / (
            np.linalg.norm(known_embeddings, axis=1, keepdims=True) + 1e-9
        )
        sims = gallery @ query

        best_idx = int(np.argmax(sims))
        best_score = float(sims[best_idx])
        if best_score < threshold:
            return None
        return FaceMatch(
            user_id=known_ids[best_idx],
            score=best_score,
        )


@lru_cache(maxsize=1)
def get_face_recognizer() -> FaceRecognizer:
    """Process-wide singleton (loads weights only once)."""
    return FaceRecognizer()
