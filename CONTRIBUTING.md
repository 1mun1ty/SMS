# Contributing

## Quick checks before a PR

From repo root:

**Frontend** (`frontend/`):

```bash
npm ci
npm run lint
npm run build

# Optional strict check (same as CI TypeScript pass inside `next build`):
# npm run typecheck   # may require running `npm run build` once first so `.next/types` exists
```

**Backend** (`backend/`):

```bash
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1
# Unix: source .venv/bin/activate
pip install -r requirements.txt
set DJANGO_SECRET_KEY=local-dev-key-change-me-not-for-production-xxxxx
python manage.py check
python manage.py migrate
```

CI runs the same checks on GitHub Actions (see `.github/workflows/ci.yml`).

## Secrets and large files

- **Never commit** `.env`, `.env.local`, database files with real data, or downloaded ML weights.
- Model weights go under `backend/ml_models/` (gitignored) and are downloaded on first use—see root `README.md`.

## Branches

Use short-lived feature branches and open PRs against `main`.

## Git history / removing large blobs

If someone accidentally committed large binaries, history may need rewriting with
[`git-filter-repo`](https://github.com/newren/git-filter-repo). After rewriting,
collaborators must re-clone or reset hard to the new history; coordinate a **force-push**
with your team.
