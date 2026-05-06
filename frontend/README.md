# Frontend — Next.js 15

Next.js 15 (App Router) frontend for the Student Monitoring System.

## Stack

| Layer       | Technology                                  |
|-------------|---------------------------------------------|
| Framework   | Next.js 15 (App Router, React 18, TS)       |
| Styling     | Tailwind CSS 3                              |
| Data fetching | Axios + TanStack Query                    |
| State       | Zustand (with persist)                      |
| Charts      | Recharts                                    |
| Icons       | Lucide React                                |
| Toasts      | Sonner                                      |

## Structure

```
src/
├── app/
│   ├── (auth)/login, (auth)/register       # Auth pages w/ shared layout
│   ├── dashboard/                          # Admin/teacher dashboard
│   │   ├── students/
│   │   ├── monitoring/                     # Live webcam detection UI
│   │   ├── attendance/
│   │   └── reports/
│   ├── portal/                             # Student self-service portal
│   ├── layout.tsx, providers.tsx, globals.css
│   └── page.tsx                            # Landing page
├── components/
│   ├── AuthGuard.tsx
│   └── Sidebar.tsx
├── lib/
│   ├── api.ts      # Axios client w/ JWT interceptor + refresh
│   ├── types.ts    # Shared API types
│   └── utils.ts    # cn() helper
└── store/
    └── auth.ts     # Zustand auth store (persisted)
```

## Setup

```bash
cd frontend
npm install
copy .env.example .env.local           # set NEXT_PUBLIC_API_URL
npm run dev
```

Open `http://localhost:3000`.

Make sure the Django backend is running on `http://localhost:8000`
(override via `NEXT_PUBLIC_API_URL`).

## Notes

- JWT tokens are stored in `localStorage` (`sms_access_token`,
  `sms_refresh_token`). The axios client refreshes the access token
  automatically when a 401 is returned.
- The `/dashboard/monitoring` page opens the webcam with
  `getUserMedia`, captures a frame on demand, and posts it to
  `POST /api/v1/monitoring/analyze-image/`. Detected face/body boxes
  are drawn on an overlay canvas.
- Role-based routing: `admin`/`teacher` → `/dashboard`, `student` →
  `/portal` (enforced by `AuthGuard`).
