#!/usr/bin/env bash
# Fresh LOCAL demo database: drop the dev Postgres volume, migrate, seed, sync Stripe TEST plans.
# Refuses unless DATABASE_URL points at localhost. Seed password comes from the private folder.
set -euo pipefail
cd "$(dirname "$0")/../.."
envval() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }
DATABASE_URL="$(envval DATABASE_URL)"
STRIPE_MODE="$(envval STRIPE_MODE)"
case "$DATABASE_URL" in
  *@localhost:*|*@127.0.0.1:*) ;;
  *) echo "refusing: DATABASE_URL is not local" >&2; exit 1 ;;
esac
[ "${STRIPE_MODE:-}" = "test" ] || { echo "refusing: STRIPE_MODE must be test" >&2; exit 1; }
PWF="../secureflow-fintech-private/local-seed-password.txt"
[ -f "$PWF" ] || { echo "missing $PWF" >&2; exit 1; }

rm -f ../secureflow-fintech-private/demo/demo-totp-secrets.json
docker compose rm -sf db >/dev/null
docker volume rm -f fintech-secure-saas_postgres_data >/dev/null
docker compose up -d db >/dev/null
for _ in $(seq 1 60); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' fintech-secure-saas-db-1 2>/dev/null)" = healthy ] && break
  sleep 2
done
npm run -s db:migrate | tail -1
SEED_PASSWORD="$(head -1 "$PWF")" npm run -s db:seed | head -1
npm run -s stripe:sync-plans >/dev/null && echo "plans synced (test mode)"
