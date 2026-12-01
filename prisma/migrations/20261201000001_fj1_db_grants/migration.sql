-- FJ1: least-privilege grants for the app role (docs/00 platform baseline, docs/fintech/08 §3).
-- Roles are created by docker/postgres/init (local) or the platform (other environments).
-- sf_app may read/write operational tables but can only SELECT/INSERT the audit trail (FT-25).

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "User", "Session" TO sf_app;

GRANT SELECT, INSERT ON TABLE "AuditEvent" TO sf_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditEvent" FROM sf_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sf_app;

-- Belt and braces: even a role that is later granted UPDATE/DELETE cannot rewrite history.
CREATE OR REPLACE FUNCTION audit_event_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditEvent is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_event_no_update_delete
  BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION audit_event_append_only();
