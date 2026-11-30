-- Registro mínimo de entregas del webhook de llamadas del Autopilot (diagnóstico).
-- Sin datos personales: solo el resultado, si venía firmado y la hora. Aditiva. Solo QA por ahora.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $$
BEGIN
  IF current_database() NOT IN ('neondb', 'axiomos_offers_qa') THEN
    RAISE EXCEPTION 'Base no autorizada para esta migración: %', current_database();
  END IF;
END
$$;
CREATE TABLE IF NOT EXISTS axiomos_commercial.call_webhook_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id TEXT NOT NULL CHECK (tenant_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  outcome TEXT NOT NULL CHECK (outcome ~ '^[a-z_]{2,30}$'),
  signed BOOLEAN NOT NULL,
  event_type VARCHAR(60),
  received_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE axiomos_commercial.call_webhook_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE axiomos_commercial.call_webhook_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS call_webhook_log_tenant ON axiomos_commercial.call_webhook_log;
CREATE POLICY call_webhook_log_tenant ON axiomos_commercial.call_webhook_log
  USING (tenant_id = current_setting('axiomos.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('axiomos.tenant_id', true));
DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['axiomos_commercial_writer', 'axiomos_autopilot_qa_offer_writer'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA axiomos_commercial TO %I', r);
      EXECUTE format('GRANT INSERT ON axiomos_commercial.call_webhook_log TO %I', r);
    END IF;
  END LOOP;
END
$$;
COMMIT;
