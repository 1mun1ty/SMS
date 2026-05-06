# Backend — Django REST Framework

Django 5.x + DRF API for the Student Monitoring System.

## Stack

| Layer       | Technology                                      |
|-------------|-------------------------------------------------|
| Framework   | Django 5 + Django REST Framework                |
| Database    | PostgreSQL (via `psycopg` 3)                    |
| Auth        | JWT (`djangorestframework-simplejwt`)           |
| API docs    | `drf-spectacular` → Swagger UI / ReDoc          |
| Body detect | YOLOv8 (Ultralytics)                            |
| Face detect + recog | InsightFace `buffalo_l` (RetinaFace + ArcFace) |
| Image I/O   | OpenCV-Python (headless), Pillow, NumPy         |

## Apps

```
apps/
├── accounts/      # Custom User (email login) + JWT endpoints
├── students/      # Student profile, courses, face enrollment
├── attendance/    # Sessions + attendance records
├── monitoring/    # Live/video monitoring + ML pipeline (YOLO + InsightFace)
│   └── ml/
│       ├── body_detector.py     # YOLOv8 wrapper
│       ├── face_recognizer.py   # InsightFace wrapper + cosine matcher
│       └── pipeline.py          # Combined body + face pipeline
└── reports/       # Dashboard stats + attendance reports
```

## Setup

```bash
cd backend

python -m venv venv
venv\Scripts\activate            # PowerShell: venv\Scripts\Activate.ps1
# source venv/bin/activate        # macOS / Linux

pip install --upgrade pip
pip install -r requirements.txt

copy .env.example .env            # edit DB credentials, etc.

python manage.py makemigrations
python manage.py migrate
python manage.py createsuperuser

python manage.py runserver 8000
```

API base URL: `http://localhost:8000/api/v1/`
Swagger docs: `http://localhost:8000/api/docs/`
Django admin: `http://localhost:8000/admin/`

## Core API endpoints

### Auth

| Method | Endpoint                   | Description            |
|--------|----------------------------|------------------------|
| POST   | `/api/v1/auth/register/`   | Create a new user      |
| POST   | `/api/v1/auth/login/`      | JWT login (email/pass) |
| POST   | `/api/v1/auth/refresh/`    | Refresh access token   |
| POST   | `/api/v1/auth/logout/`     | Blacklist refresh token|
| GET/PATCH | `/api/v1/auth/me/`      | Current user profile   |

### Students

| Method | Endpoint                                      | Description                       |
|--------|-----------------------------------------------|-----------------------------------|
| GET/POST | `/api/v1/students/`                         | List / create student             |
| GET/PATCH/DELETE | `/api/v1/students/{id}/`            | Retrieve / update / delete        |
| POST   | `/api/v1/students/enroll-face/`              | Upload images + student_id to enroll face embeddings |
| GET/POST | `/api/v1/students/courses/`                | Course CRUD                       |

### Monitoring

| Method | Endpoint                                  | Description                               |
|--------|-------------------------------------------|-------------------------------------------|
| GET/POST | `/api/v1/monitoring/sessions/`          | CRUD for monitoring sessions              |
| GET    | `/api/v1/monitoring/detections/`         | Read-only detection log                   |
| POST   | `/api/v1/monitoring/analyze-image/`      | Upload single image, get face + body detections |

### Attendance

| Method | Endpoint                                  | Description                      |
|--------|-------------------------------------------|----------------------------------|
| GET/POST | `/api/v1/attendance/sessions/`          | Attendance session CRUD          |
| GET/POST | `/api/v1/attendance/records/`           | Attendance record CRUD           |

### Reports

| Method | Endpoint                                              | Description                 |
|--------|-------------------------------------------------------|-----------------------------|
| GET    | `/api/v1/reports/dashboard/`                          | Admin dashboard counters    |
| GET    | `/api/v1/reports/students/{id}/attendance/`           | Per-student attendance %    |

## ML Notes

- `yolov8n.pt` is auto-downloaded by Ultralytics on first inference
  (~6 MB). Swap `YOLO_MODEL` in `.env` to `yolov8s.pt` / `yolov8m.pt` /
  `yolov8l.pt` for higher accuracy.
- InsightFace `buffalo_l` (~326 MB) is downloaded to
  `backend/ml_models/models/buffalo_l/` on first call.
- Face matching uses cosine similarity on L2-normalized ArcFace
  embeddings. Adjust `FACE_MATCH_THRESHOLD` (default `0.45`) in `.env`.
- For GPU inference, install `onnxruntime-gpu` (instead of
  `onnxruntime`) and change `ctx_id=-1` → `ctx_id=0` in
  `apps/monitoring/ml/face_recognizer.py`.
