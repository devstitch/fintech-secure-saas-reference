#!/bin/bash
# Create least-privilege app roles used by DATABASE_URL / DATABASE_MIGRATOR_URL.
# Table grants and the AuditEvent REVOKEs live in prisma/migrations (FJ1 db_grants).
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sf_app') THEN
    CREATE ROLE sf_app LOGIN PASSWORD '${SF_APP_PASSWORD}';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sf_migrator') THEN
    CREATE ROLE sf_migrator LOGIN PASSWORD '${SF_MIGRATOR_PASSWORD}';
  END IF;
END
\$\$;

GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO sf_app;
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO sf_migrator;
GRANT ALL PRIVILEGES ON DATABASE ${POSTGRES_DB} TO sf_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO sf_migrator;
GRANT USAGE ON SCHEMA public TO sf_app;
EOSQL