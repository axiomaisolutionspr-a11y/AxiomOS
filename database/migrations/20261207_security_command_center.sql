-- AxiomAI Security Command Center — esquema inicial.
-- PROPUESTA: NO está aplicada en Neon. Probada solo en PGlite (tests/security-schema.test.mjs).
-- Esquema aparte (axiomos_security) para no tocar las tablas del CRM.
-- Aditivo e idempotente (IF NOT EXISTS). Multi-cliente por tenant_id.

CREATE SCHEMA IF NOT EXISTS axiomos_security;

CREATE TABLE IF NOT EXISTS axiomos_security.sites (
  id          text PRIMARY KEY,
  tenant_id   text NOT NULL,
  name        text NOT NULL,
  tz          text NOT NULL DEFAULT 'America/Puerto_Rico',
  address     text,
  crm_contact_id text,                       -- enlace opcional al prospecto/cliente en AxiomOS
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS axiomos_security.zones (
  id          text NOT NULL,
  site_id     text NOT NULL REFERENCES axiomos_security.sites(id) ON DELETE CASCADE,
  name        text NOT NULL,
  restricted  boolean NOT NULL DEFAULT false,
  hours       jsonb,                          -- { "days": [1,2,3,4,5], "open": 8, "close": 18 }
  x           real, y real, w real, h real,  -- posición en el plano (metros)
  PRIMARY KEY (site_id, id)
);

CREATE TABLE IF NOT EXISTS axiomos_security.devices (
  id          text PRIMARY KEY,
  site_id     text NOT NULL REFERENCES axiomos_security.sites(id) ON DELETE CASCADE,
  zone_id     text,
  kind        text NOT NULL CHECK (kind IN ('camera','door','sensor','checkpoint','robot','panel','gateway')),
  vendor      text,                           -- onvif, axis, verkada, milestone, frigate, spot, unitree, ros2...
  name        text NOT NULL,
  external_ref text,                          -- id del equipo en el sistema del fabricante
  status      text NOT NULL DEFAULT 'online' CHECK (status IN ('online','offline','maintenance')),
  last_seen_at timestamptz,
  FOREIGN KEY (site_id, zone_id) REFERENCES axiomos_security.zones(site_id, id)
);

CREATE TABLE IF NOT EXISTS axiomos_security.events (
  id          text PRIMARY KEY,
  site_id     text NOT NULL REFERENCES axiomos_security.sites(id) ON DELETE CASCADE,
  zone_id     text,
  device_id   text,
  source      text NOT NULL CHECK (source IN ('onvif','frigate','access','sensor','robot','guard','vendor')),
  type        text NOT NULL,
  severity    smallint NOT NULL CHECK (severity BETWEEN 1 AND 5),
  confidence  real CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  media       jsonb,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw         jsonb                           -- payload original del fabricante, para auditoría
);
CREATE INDEX IF NOT EXISTS events_site_time_idx ON axiomos_security.events (site_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS events_zone_time_idx ON axiomos_security.events (site_id, zone_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS axiomos_security.incidents (
  id          text PRIMARY KEY,
  site_id     text NOT NULL REFERENCES axiomos_security.sites(id) ON DELETE CASCADE,
  zone_id     text,
  priority    text NOT NULL CHECK (priority IN ('P1','P2','P3','P4')),
  title       text NOT NULL,
  rule_id     text NOT NULL,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','dispatched','on_scene','resolved','false_alarm')),
  opened_at   timestamptz NOT NULL,
  ack_due_at  timestamptz NOT NULL,
  acknowledged_at timestamptz,
  closed_at   timestamptz,
  close_reason text,
  assignee_kind text CHECK (assignee_kind IS NULL OR assignee_kind IN ('guard','robot','police','other')),
  assignee_id text,
  sop         jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Para cerrar hace falta nota (igual que en el motor).
  CONSTRAINT incidents_close_needs_reason CHECK (status NOT IN ('resolved','false_alarm') OR (closed_at IS NOT NULL AND length(trim(coalesce(close_reason,''))) > 0))
);
CREATE INDEX IF NOT EXISTS incidents_open_idx ON axiomos_security.incidents (site_id, priority, opened_at) WHERE status NOT IN ('resolved','false_alarm');

CREATE TABLE IF NOT EXISTS axiomos_security.incident_events (
  incident_id text NOT NULL REFERENCES axiomos_security.incidents(id) ON DELETE CASCADE,
  event_id    text NOT NULL REFERENCES axiomos_security.events(id) ON DELETE CASCADE,
  PRIMARY KEY (incident_id, event_id)
);

-- Bitácora inmutable: solo se agregan filas (evidencia).
CREATE TABLE IF NOT EXISTS axiomos_security.incident_timeline (
  id          bigserial PRIMARY KEY,
  incident_id text NOT NULL REFERENCES axiomos_security.incidents(id) ON DELETE CASCADE,
  at          timestamptz NOT NULL,
  kind        text NOT NULL,
  actor       text NOT NULL,
  text        text NOT NULL
);

CREATE OR REPLACE FUNCTION axiomos_security.timeline_is_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'incident_timeline es solo de agregar: no se puede % filas', TG_OP;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS incident_timeline_no_update ON axiomos_security.incident_timeline;
CREATE TRIGGER incident_timeline_no_update BEFORE UPDATE OR DELETE ON axiomos_security.incident_timeline
  FOR EACH ROW EXECUTE FUNCTION axiomos_security.timeline_is_append_only();

CREATE TABLE IF NOT EXISTS axiomos_security.guards (
  id          text PRIMARY KEY,
  tenant_id   text NOT NULL,
  name        text NOT NULL,
  phone       text,
  license_no  text,                           -- licencia de guardia (Policía de PR)
  status      text NOT NULL DEFAULT 'off_duty' CHECK (status IN ('off_duty','available','busy'))
);

CREATE TABLE IF NOT EXISTS axiomos_security.tours (
  id          text PRIMARY KEY,
  site_id     text NOT NULL REFERENCES axiomos_security.sites(id) ON DELETE CASCADE,
  name        text NOT NULL,
  checkpoints jsonb NOT NULL                  -- [{ "id": "cp-lobby", "name": "Recepción", "everyMinutes": 60 }]
);

CREATE TABLE IF NOT EXISTS axiomos_security.checkpoint_scans (
  id          bigserial PRIMARY KEY,
  tour_id     text NOT NULL REFERENCES axiomos_security.tours(id) ON DELETE CASCADE,
  checkpoint_id text NOT NULL,
  guard_id    text REFERENCES axiomos_security.guards(id),
  scanned_at  timestamptz NOT NULL,
  method      text NOT NULL DEFAULT 'qr' CHECK (method IN ('qr','nfc','ble','manual'))
);

CREATE TABLE IF NOT EXISTS axiomos_security.robots (
  id          text PRIMARY KEY REFERENCES axiomos_security.devices(id) ON DELETE CASCADE,
  vendor      text NOT NULL,                  -- spot, unitree, ros2, sim
  dock_x real, dock_y real,
  battery     real CHECK (battery IS NULL OR battery BETWEEN 0 AND 1),
  status      text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','patrolling','responding','on_scene','returning','charging','offline')),
  pose        jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS axiomos_security.robot_missions (
  id          text PRIMARY KEY,
  robot_id    text NOT NULL REFERENCES axiomos_security.robots(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('patrol','respond','inspect','return')),
  waypoints   jsonb NOT NULL,
  incident_id text REFERENCES axiomos_security.incidents(id),
  state       text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','paused','succeeded','failed','aborted')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
