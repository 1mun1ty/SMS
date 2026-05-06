# Student Monitoring System

AI-powered student attendance and monitoring platform using face and body
detection.

- **Frontend:** Next.js 15 (App Router, TypeScript, Tailwind)
- **Backend:** Django 5 + Django REST Framework (JWT auth)
- **Database:** SQLite by default (PostgreSQL optional via `.env`)
- **ML:**
  - **Body detection** — YOLOv8 (`ultralytics`)
  - **Face detection + recognition** — InsightFace `buffalo_l`
    (RetinaFace detector + ArcFace ResNet-50 embeddings)
  - Matching via cosine similarity on L2-normalized 512-d embeddings

## Why this model stack?

| Requirement                  | Choice                | Why                                                                 |
|------------------------------|-----------------------|---------------------------------------------------------------------|
| Detect all students in room  | **YOLOv8**            | SOTA person detector, fast (real-time on CPU), easy to fine-tune    |
| Recognize individual faces   | **InsightFace (ArcFace)** | Industry-leading face recognition accuracy; embeddings are small (512-d) so matching is fast even with thousands of enrolled students |
| Accurate face detection at angles | **RetinaFace** (bundled with InsightFace buffalo_l) | Handles small/rotated/partial faces better than Haar / MTCNN |
| Runs on CPU / GPU            | Both libs support ONNX + CUDA | Works on laptops for the FYP, can be moved to GPU in production    |

Alternatives considered: MediaPipe (lighter but lower recognition
accuracy), dlib (older, less accurate), custom trained YOLO-face
(more work, not needed when InsightFace already solves it).

## Repository layout

```
Student-Monitoring-System/
├── backend/            Django REST Framework API + ML pipeline
│   ├── apps/
│   │   ├── accounts/      Users + JWT auth
│   │   ├── students/      Students, courses, face enrollment
│   │   ├── attendance/    Sessions + attendance records
│   │   ├── monitoring/    Detections + ML pipeline (YOLO + InsightFace)
│   │   └── reports/       Dashboard + per-student reports
│   ├── config/         Django project config
│   ├── ml_models/      gitignored — downloaded weights at runtime (see below)
│   ├── requirements.txt
│   └── manage.py
├── frontend/           Next.js 15 App Router
│   ├── src/app/        Pages (landing, auth, dashboard, portal)
│   ├── src/components/ Sidebar, AuthGuard, …
│   ├── src/lib/        Axios client, types, utils
│   └── package.json
└── docs/               Architecture docs
```

## Run locally (end-to-end)

### Prerequisites

- **Node.js 20+** and npm
- **Python 3.11+** (3.12 recommended for CI parity)
- **FFmpeg** on PATH if you use **RTSP** cameras (see [Live Surveillance](#live-surveillance--multi-camera))
- **PostgreSQL** only if you set `DB_ENGINE=postgres` in `backend/.env`

### 1) Backend

From repo root:

```bash
cd backend

python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt

# Face recognition / monitoring ML (YOLO + InsightFace) — optional but needed for analyze/live AI
pip install -r requirements-ml.txt

copy .env.example .env   # Windows — Unix: cp .env.example .env
# Edit .env: set DJANGO_SECRET_KEY; leave DB_ENGINE=sqlite for zero DB setup,
# or set DB_ENGINE=postgres and fill DB_* after creating the database.

python manage.py migrate
python manage.py createsuperuser

python manage.py runserver 8000
```

- **API base:** `http://127.0.0.1:8000/api/v1/`
- **Swagger:** `http://127.0.0.1:8000/api/docs/` (or `/api/schema/` for OpenAPI JSON)

### 2) Frontend

```bash
cd frontend
npm ci
copy .env.example .env.local   # Windows — Unix: cp .env.example .env.local

npm run dev
```

Use **`http://127.0.0.1:3000`** in the browser.  
For phones/other PCs on your LAN: `npm run dev:lan` and point `NEXT_PUBLIC_API_URL` at your PC’s LAN IP (see `frontend/.env.example`).

### Important URLs

| Service | URL |
|--------|-----|
| Next.js app | `http://127.0.0.1:3000` |
| Django API | `http://127.0.0.1:8000/api/v1/` |
| API docs | `http://127.0.0.1:8000/api/docs/` |

## ML weights (not stored in Git)

Model files (**YOLO `.pt`**, **InsightFace `buffalo_l`**, etc.) are **not committed**. They download into **`backend/ml_models/`** on first use (that folder is gitignored). Expect roughly **~6 MB** for `yolov8n.pt` and **~300+ MB** for `buffalo_l` depending on packaging.

Install **`requirements-ml.txt`** before using enrollment, `analyze-image`, or live AI tiles.

## Troubleshooting

| Issue | What to try |
|-------|-------------|
| Frontend cannot reach API (`ECONNREFUSED`) | Use **`127.0.0.1`** instead of `localhost` on Windows (IPv6 vs IPv4). Set `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000` — see `frontend/.env.example`. |
| RTSP cameras fail / no HLS | Install **FFmpeg** and ensure `ffmpeg` is on **PATH**. |
| ML endpoints return 503 | Install **`pip install -r backend/requirements-ml.txt`**. Use Python 3.11/3.12 if wheels fail on newer Python. |
| GitHub push rejected (large file) | Never commit `backend/ml_models/` or `*.pt` / large zips. Use `.gitignore` as in this repo; see `CONTRIBUTING.md` if history already contains large blobs. |
| LAN / mobile testing | Backend: `python manage.py runserver 0.0.0.0:8000` and add your host to `DJANGO_ALLOWED_HOSTS`. Frontend: `npm run dev:lan` and fix `NEXT_PUBLIC_API_URL` + `CORS_ALLOWED_ORIGINS`. |

Continuous integration (frontend lint + `next build`, backend Django check + migrate) runs on **GitHub Actions** — see `.github/workflows/ci.yml`.

## First run checklist

1. Open `http://localhost:3000/register` and create an **admin** user.
2. Sign in — you'll be redirected to `/dashboard`.
3. In Django admin (`/admin/`) create a `Student` profile linked to a
   student-role user, plus at least one `Course`.
4. Use the API (`POST /api/v1/students/enroll-face/`) or write a small
   script to enroll 3-5 face images per student. This creates the
   ArcFace embeddings used for matching.
5. Go to `/dashboard/monitoring`, start the camera, click **Analyze
   frame** — you'll see bounding boxes around bodies (green) and faces
   (blue if matched, amber if unknown).

## API highlights

Base URL: `/api/v1/`

| Method | Endpoint                         | Purpose                                  |
|--------|----------------------------------|------------------------------------------|
| POST   | `/auth/register/`                | Create user                              |
| POST   | `/auth/login/`                   | JWT login (email + password)             |
| POST   | `/auth/refresh/`                 | Refresh access token                     |
| GET    | `/auth/me/`                      | Current user                             |
| GET/POST | `/students/`                   | List / create student                    |
| POST   | `/students/enroll-face/`         | Upload images to enroll face embeddings  |
| POST   | `/monitoring/analyze-image/`     | Run YOLO + InsightFace on an image       |
| GET/POST | `/monitoring/sessions/`        | Monitoring session CRUD                  |
| GET/POST | `/attendance/sessions/`        | Attendance session CRUD                  |
| GET    | `/reports/dashboard/`            | Admin dashboard counters                 |
| GET    | `/reports/students/{id}/attendance/` | Per-student attendance %             |

Full OpenAPI schema at `/api/schema/`, interactive docs at `/api/docs/`.

## ML configuration

All tunable via `backend/.env`:

| Variable              | Default       | Meaning                                        |
|-----------------------|---------------|------------------------------------------------|
| `YOLO_MODEL`          | `yolov8n.pt`  | YOLOv8 weights — swap for `yolov8s/m/l.pt`     |
| `INSIGHTFACE_MODEL`   | `buffalo_l`   | InsightFace model pack                         |
| `FACE_MATCH_THRESHOLD`| `0.45`        | Cosine similarity threshold for a match (raise for fewer false positives, lower for higher recall) |

Weights are downloaded automatically to `backend/ml_models/` on first
use. `yolov8n.pt` ≈ 6 MB, `buffalo_l` ≈ 326 MB.

## Live Surveillance — multi-camera

The admin dashboard at `/dashboard/monitoring` is a **multi-camera live
surveillance** view with cross-camera face tracking.

### Supported camera types

| Type | Played via | Frame capture | Setup |
|------|------------|---------------|-------|
| **Browser Webcam** | `navigator.mediaDevices.getUserMedia` | client-side (canvas → POST) | nothing — browser asks for permission |
| **MJPEG (Mobile IP cam)** | `<img src="…/video">` | server-side (`cv2.VideoCapture`) | install [IP Webcam](https://play.google.com/store/apps/details?id=com.pas.webcam) on your phone, use its `/video` URL |
| **Snapshot URL** | polled `<img>` with cache-buster | server-side (HTTP GET) | any endpoint that returns a fresh JPEG |
| **RTSP / CCTV** | hls.js consuming server HLS | server-side (`cv2.VideoCapture`) | requires `ffmpeg` on the backend host |

### RTSP transcoding

RTSP streams are transcoded to low-latency HLS server-side via FFmpeg.
For RTSP support **install FFmpeg** and ensure `ffmpeg` is on PATH:

- Windows: `choco install ffmpeg` (or download from <https://www.gyan.dev/ffmpeg/builds/>)
- macOS: `brew install ffmpeg`
- Debian/Ubuntu: `sudo apt install ffmpeg`

Stream segments are written to `backend/media/streams/{camera_id}/`. The
HLS playlist is auto-killed after ~90 s of no client heartbeat. Other
camera types do not need FFmpeg.

### Features

- Add / remove cameras dynamically (admin only). Cameras persist in DB.
- 1 / 2 / 3 / 4-up grid layout.
- Per-tile pause, AI-on/off, reconnect, expand-fullscreen, remove.
- Global **Boundaries on/off** toggle to hide all bounding boxes.
- Adaptive per-tile detection loop — automatically backs off when the
  backend is busy.
- Cross-camera tracker sidebar showing every detected student/teacher,
  the last camera that saw them, and how long ago.
- Detections persisted to the existing `Detection` table for replay/
  reports, linked to a daily live `MonitoringSession` per camera.

## Roadmap / next steps

- [ ] Video upload pipeline (Celery + Redis — stubs already in
      `requirements.txt`)
- [ ] WebSocket live streaming (Channels is installed, consumer TODO)
- [ ] Auto-mark attendance when a detection matches an enrolled student
      during a scheduled session
- [ ] Posture / activity classification on top of YOLO pose
- [ ] Export reports as PDF / Excel
- [ ] WebRTC publishing for sub-second latency on RTSP cams (replacing HLS)

## License

Released under the [MIT License](LICENSE). Suitable for academic projects (FYP) and further development.
