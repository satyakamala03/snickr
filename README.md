# snickr

Team chat-style app (React + Flask + PostgreSQL). API and scope live in [`feature_doc.md`](feature_doc.md).

## Repository layout

| Path | Purpose |
|------|---------|
| `db/` | Schema (`init_db.sql`), stored procedures (`procedures.sql`), seeds, reset script |
| `backend/` | Flask app (`backend/app/`) |
| `frontend/` | Vite + React (scaffold when ready) |
| `docs/` | Write-up drafts, diagrams |

## GitHub

1. Create an empty repository on GitHub (no README/license if this repo already has them).
2. From this folder:

```bash
git init
git branch -M main
git remote add origin <your-repo-url>
git add .
git commit -m "Initial project structure"
git push -u origin main
```

Environment templates: `backend/.env.example`, `frontend/.env.example` (when the frontend is scaffolded).
