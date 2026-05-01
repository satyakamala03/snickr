#!/usr/bin/env bash
# Reset local database: schema + procedures + sample data.
# Usage:
#   export DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DBNAME'
#   ./db/reset.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is not set." >&2
  exit 1
fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/db/init_db.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/db/procedures.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/db/sample_data.sql"
