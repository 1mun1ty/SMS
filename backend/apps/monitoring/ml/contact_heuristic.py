"""
Geometry helpers for physical proximity between detected people.

Important: this is **not** violence/fight classification — only bounding-box
overlap between YOLO \"person\" boxes. Used with **temporal smoothing** in the
detection worker to reduce false alarms from students standing nearby.
"""

from __future__ import annotations

from typing import Any, Sequence


def _axis_iou(
    a_x1: float,
    a_y1: float,
    a_x2: float,
    a_y2: float,
    b_x1: float,
    b_y1: float,
    b_x2: float,
    b_y2: float,
) -> float:
    x1 = max(a_x1, b_x1)
    y1 = max(a_y1, b_y1)
    x2 = min(a_x2, b_x2)
    y2 = min(a_y2, b_y2)
    iw = max(0.0, x2 - x1)
    ih = max(0.0, y2 - y1)
    inter = iw * ih
    area_a = max(0.0, a_x2 - a_x1) * max(0.0, a_y2 - a_y1)
    area_b = max(0.0, b_x2 - b_x1) * max(0.0, b_y2 - b_y1)
    union = area_a + area_b - inter
    return 0.0 if union <= 0 else inter / union


def _box_coords(body: Any) -> tuple[float, float, float, float]:
    if hasattr(body, "x1"):
        return float(body.x1), float(body.y1), float(body.x2), float(body.y2)
    if isinstance(body, dict):
        return (
            float(body["x1"]),
            float(body["y1"]),
            float(body["x2"]),
            float(body["y2"]),
        )
    raise TypeError("body must have x1..y2 or be a dict")


def max_person_pair_iou(bodies: Sequence[Any]) -> float:
    """Maximum IoU among distinct pairs of detections with class_id == 0 (person)."""
    persons: list[tuple[float, float, float, float]] = []
    for b in bodies:
        cid = getattr(b, "class_id", None)
        if cid is None and isinstance(b, dict):
            cid = b.get("class_id", 0)
        if int(cid or 0) != 0:
            continue
        persons.append(_box_coords(b))
    if len(persons) < 2:
        return 0.0
    best = 0.0
    for i in range(len(persons)):
        for j in range(i + 1, len(persons)):
            ax1, ay1, ax2, ay2 = persons[i]
            bx1, by1, bx2, by2 = persons[j]
            best = max(best, _axis_iou(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2))
    return best
