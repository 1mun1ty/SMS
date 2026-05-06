"""
YOLOv8 person/body detection.

Uses ultralytics.YOLO with the COCO-pretrained `yolov8n.pt` (or larger)
weights. Class 0 = "person".

Weights are downloaded automatically to `settings.ML_MODELS_DIR` on first
use.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import List

import numpy as np
from django.conf import settings


@dataclass
class BodyDetection:
    x1: float
    y1: float
    x2: float
    y2: float
    confidence: float
    class_id: int = 0  # 0 = person


class BodyDetector:
    """Thin wrapper around a YOLOv8 model for person detection."""

    PERSON_CLASS_ID = 0

    def __init__(self, model_name: str | None = None) -> None:
        self.model_name = model_name or settings.YOLO_MODEL
        self._model = None

    def _load(self):
        if self._model is None:
            # Lazy import so that Django can start without heavy deps installed.
            from ultralytics import YOLO

            weights_path = Path(settings.ML_MODELS_DIR) / self.model_name
            # ultralytics auto-downloads if the path doesn't exist.
            self._model = YOLO(str(weights_path) if weights_path.exists() else self.model_name)
        return self._model

    def detect(
        self,
        image: np.ndarray,
        # Phone / lab lighting can be dim; 0.28 is still safe for COCO "person" class
        # on yolov8n. Raise if you get spurious false positives in empty rooms.
        conf_threshold: float = 0.28,
        iou_threshold: float = 0.45,
    ) -> List[BodyDetection]:
        """
        Run detection on a BGR image (OpenCV format). Returns only "person"
        class detections.
        """
        model = self._load()
        results = model.predict(
            source=image,
            conf=conf_threshold,
            iou=iou_threshold,
            classes=[self.PERSON_CLASS_ID],
            verbose=False,
        )

        detections: List[BodyDetection] = []
        for result in results:
            if result.boxes is None:
                continue
            for box in result.boxes:
                xyxy = box.xyxy[0].cpu().numpy().astype(float)
                conf = float(box.conf[0].cpu().numpy())
                cls = int(box.cls[0].cpu().numpy())
                detections.append(
                    BodyDetection(
                        x1=xyxy[0],
                        y1=xyxy[1],
                        x2=xyxy[2],
                        y2=xyxy[3],
                        confidence=conf,
                        class_id=cls,
                    )
                )
        return detections


@lru_cache(maxsize=1)
def get_body_detector() -> BodyDetector:
    """Process-wide singleton (loads weights only once)."""
    return BodyDetector()
