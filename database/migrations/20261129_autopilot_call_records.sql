-- AxiomOS Autopilot — llamadas reales recibidas por la línea del Autopilot (Telnyx).
-- Aditiva: solo crea una tabla nueva. No toca call_leads ni ninguna tabla del CRM actual.
-- Multicliente: tenant_id + RLS (fijar axiomos.tenant_id en la transacción).
-- Aplicar primero en la rama Neon de QA (axiomos_offers_qa). No aplicar a producción sin autorización.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DO $$
BEGIN
  IF current_database() NOT IN ('neondb', 'axiomos_offers_qa') THEN
    RAISE EXCEPTION 'Base no autorizada para esta migración: %', current_database();
  END IF;
END
$$;
CREATE SCHEMA IF NOT EXISTS axiomos_commercial;
REVOKE ALL ON SCHEMA axiomos_commercial FROM PUBLIC;

CREATE TABLE IF NOT EXISTS axiomos_commercial.call_records (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id TEXT NOT NULL CHECK (tenant_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  conversation_id TEXT NOT NULL CHECK (length(conversation_id) BETWEEN 8 AND 100),
  line_phone VARCHAR(20) NOT NULL CHECK (line_phone ~ '^\+[1-9][0-9]{7,14}$'),
  caller_phone VARCHAR(40),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  caller_name VARCHAR(120),
  caller_company VARCHAR(160),
  call_reason VARCHAR(600),
  call_classification VARCHAR(40),
  call_outcome VARCHAR(40),
  next_action VARCHAR(400),
  call_summary VARCHAR(2000),
  received_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (tenant_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS call_records_recent ON axiomos_commercial.call_records (tenant_id, received_at DESC);

ALTER TABLE axiomos_commercial.call_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE axiomos_commercial.call_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS call_records_tenant ON axiomos_commercial.call_records;
CREATE POLICY call_records_tenant ON axiomos_commercial.call_records
  USING (tenant_id = current_setting('axiomos.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('axiomos.tenant_id', true));

-- Permisos para los roles que ya existan. No crea roles ni contraseñas.
-- Lectores: solo SELECT. Escritores: SELECT e INSERT (sin UPDATE ni DELETE: el historial no se reescribe).
DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['axiomos_commercial_reader', 'axiomos_offers_qa_reader'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA axiomos_commercial TO %I', r);
      EXECUTE format('GRANT SELECT ON axiomos_commercial.call_records TO %I', r);
    END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['axiomos_commercial_writer', 'axiomos_autopilot_qa_offer_writer'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA axiomos_commercial TO %I', r);
      EXECUTE format('GRANT SELECT, INSERT ON axiomos_commercial.call_records TO %I', r);
    END IF;
  END LOOP;
END
$$;
COMMIT;
