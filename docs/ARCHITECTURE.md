# Architecture

```
┌──────────────────────────┐        HTTPS / JSON         ┌────────────────────────────┐
│  Next.js 15 (frontend)   │ ─────────────────────────▶ │  Django REST Framework API │
│  - App Router (RSC)      │   Authorization: Bearer    │  - JWT auth (SimpleJWT)    │
│  - Tailwind + shadcn-    │   (access token)           │  - django-filter + DRF     │
│    inspired components   │                            │  - drf-spectacular (Swagger)│
│  - TanStack Query        │ ◀───────────────────────── │                             │
│  - Zustand (auth state)  │      JSON responses        └──────┬───────────────┬──────┘
│  - getUserMedia for live │                                   │               │
│    webcam frames         │                                   ▼               ▼
└─────────────┬────────────┘                            ┌────────────┐   ┌─────────────┐
              │                                         │ PostgreSQL │   │ ML Pipeline │
              │ POST /monitoring/analyze-image/         │ (relational│   │ (Python)    │
              │ (multipart image)                       │   data)    │   └──────┬──────┘
              └──────────────────────────────────────▶  └────────────┘          │
                                                                                ▼
                                                                 ┌──────────────────────────┐
                                                                 │ YOLOv8 (ultralytics)     │
                                                                 │ → person bounding boxes  │
                                                                 ├──────────────────────────┤
                                                                 │ InsightFace buffalo_l    │
                                                                 │ → RetinaFace detector    │
                                                                 │ → ArcFace 512-d embed.   │
                                                                 ├──────────────────────────┤
                                                                 │ Gallery matcher          │
                                                                 │ cosine sim vs enrolled   │
                                                                 │ FaceEmbedding records    │
                                                                 └──────────────────────────┘
```

## Request flow — single frame analysis

1. Browser captures a frame via `getUserMedia` → draws to `<canvas>`
   → `canvas.toBlob()` as JPEG.
2. Frontend POSTs the blob to `POST /api/v1/monitoring/analyze-image/`
   (multipart, JWT in `Authorization` header).
3. DRF view decodes the image with OpenCV, calls
   `monitoring.ml.pipeline.analyze_frame(image)`.
4. `analyze_frame` runs:
   - `BodyDetector.detect()` → YOLOv8 `person` class boxes
   - `FaceRecognizer.detect()` → RetinaFace boxes + 512-d ArcFace vectors
   - Loads all `FaceEmbedding` rows, computes cosine similarity,
     returns the best match per face if above threshold
5. View serializes bodies, faces, and matches to JSON.
6. Frontend draws overlay boxes on its canvas.

## Data model

```
User (accounts)  ── role ─ student|teacher|admin
  │
  └─ Student (1:1 w/ User where role=student)
        ├─ Course (M:M)
        └─ FaceEmbedding (1:N)   # 512-d ArcFace vectors, stored as bytes

Course
  └─ AttendanceSession
        └─ AttendanceRecord (Student × Session, unique)

MonitoringSession (live | video | image)
  └─ Detection (bbox + optional matched Student)
```

## Why separate `Detection` from `AttendanceRecord`?

- `Detection` is low-level (what the model saw, per-frame).
- `AttendanceRecord` is high-level (was the student present in this class).
- A scheduled job / webhook can turn N detections of the same student
  in an `AttendanceSession` window into a single `AttendanceRecord`
  with `status=present` and a confidence score.
