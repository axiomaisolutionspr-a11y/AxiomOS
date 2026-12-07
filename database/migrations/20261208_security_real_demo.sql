-- AxiomAI Security — demo real (cámara + Telnyx). Va DESPUÉS de 20261207_security_command_center.sql.
-- PROPUESTA: NO está aplicada en Neon. Aditiva e idempotente. Probada en PGlite (tests/security-store.test.mjs).

-- Modo de la alarma y teléfonos que reciben las alertas por SMS (formato +1XXXXXXXXXX).
ALTER TABLE axiomos_security.sites ADD COLUMN IF NOT EXISTS alarm_mode text NOT NULL DEFAULT 'disarmed';
ALTER TABLE axiomos_security.sites ADD COLUMN IF NOT EXISTS alert_phones text[] NOT NULL DEFAULT '{}';
DO $$ BEGIN
  ALTER TABLE axiomos_security.sites ADD CONSTRAINT sites_alarm_mode_ok CHECK (alarm_mode IN ('disarmed','stay','away'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Tipo de sensor (puerta, ventana, cristal, movimiento, humo, pánico) para saber si dispara según el modo.
ALTER TABLE axiomos_security.devices ADD COLUMN IF NOT EXISTS sensor_type text;
DO $$ BEGIN
  ALTER TABLE axiomos_security.devices ADD CONSTRAINT devices_sensor_type_ok CHECK (sensor_type IS NULL OR sensor_type IN ('door','window','glass','motion','smoke','panic'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Una alerta por incidente, prioridad, canal y teléfono: nunca se manda dos veces el mismo SMS.
CREATE TABLE IF NOT EXISTS axiomos_security.alerts_sent (
  incident_id text NOT NULL REFERENCES axiomos_security.incidents(id) ON DELETE CASCADE,
  priority    text NOT NULL,
  channel     text NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms','call')),
  to_phone    text NOT NULL,
  status      text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending','sent','failed','skipped')),
  provider_id text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (incident_id, priority, channel, to_phone)
);
