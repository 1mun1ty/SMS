"""Face embedding storage — linked to User so both students and teachers can enroll."""

from __future__ import annotations

import uuid

import numpy as np
from django.conf import settings
from django.db import models


class FaceEmbedding(models.Model):
    """
    A single 512-d ArcFace embedding enrolled for a user. Users typically
    have 3–5 samples for robust matching.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="face_embeddings",
    )
    embedding = models.BinaryField()
    source_image = models.ImageField(
        upload_to="faces/samples/", blank=True, null=True
    )
    model_name = models.CharField(max_length=50, default="buffalo_l")
    quality_score = models.FloatField(
        null=True,
        blank=True,
        help_text="Detector confidence for the face crop used.",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["user"])]

    def __str__(self) -> str:
        return f"FaceEmbedding({self.user.email})"

    def set_vector(self, vector: np.ndarray) -> None:
        self.embedding = np.asarray(vector, dtype=np.float32).tobytes()

    def get_vector(self) -> np.ndarray:
        return np.frombuffer(self.embedding, dtype=np.float32)
