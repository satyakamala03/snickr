# Multi-stage: build React SPA, then run Flask + gunicorn (single origin: / + /api).
# Build from repo root:  docker build -t snickr .
# Run:  docker run --rm -p 8080:8080 -e PORT=8080 -e SECRET_KEY=... -e DATABASE_URL=... snickr

FROM node:20-alpine AS frontend-build
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
WORKDIR /app/backend

RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/pyproject.toml backend/wsgi.py ./
COPY backend/app ./app
COPY backend/openapi.yaml ./openapi.yaml

RUN pip install --no-cache-dir -e .

COPY --from=frontend-build /build/dist ./static

ENV PORT=8080
ENV FLASK_ENV=production
# Sessions default to the sqlalchemy backend (Postgres) once DATABASE_URL is set;
# SESSION_FILE_DIR only matters if SESSION_BACKEND=filesystem is forced.
ENV SESSION_FILE_DIR=/tmp/snickr_sessions

EXPOSE 8080

CMD ["sh", "-c", "gunicorn --bind 0.0.0.0:${PORT} --workers 1 --threads 4 wsgi:app"]
