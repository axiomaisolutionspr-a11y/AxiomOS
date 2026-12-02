-- Agenda de citas del CRM (demos y evaluaciones) que Axira consulta y llena.
-- ADITIVO: solo crea una tabla nueva. No modifica ni borra tablas existentes.
-- Restaurar: DROP TABLE crm_appointments;  (no afecta prospectos ni mensajes)

CREATE TABLE IF NOT EXISTS crm_appointments (
  id             bigserial PRIMARY KEY,
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  contact_name   text NOT NULL,
  contact_phone  text,
  contact_email  text,
  company        text,
  reason         text NOT NULL DEFAULT 'Demo',
  channel        text NOT NULL DEFAULT 'web',
  status         text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','confirmada','completada','cancelada','no_asistio')),
  link_sent_at   timestamptz,
  notes          text,
  created_by     text NOT NULL DEFAULT 'axira',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- Nunca dos citas activas a la misma hora (protege contra dos clientes reservando a la vez).
CREATE UNIQUE INDEX IF NOT EXISTS crm_appointments_active_slot
  ON crm_appointments (starts_at) WHERE status IN ('agendada','confirmada');

CREATE INDEX IF NOT EXISTS crm_appointments_starts_idx ON crm_appointments (starts_at);

-- Bloqueos de la agenda (almuerzo, vacaciones, reuniones internas). Axira no ofrece esos horarios.
CREATE TABLE IF NOT EXISTS crm_agenda_blocks (
  id          bigserial PRIMARY KEY,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  label       text NOT NULL DEFAULT 'Ocupado',
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS crm_agenda_blocks_range_idx ON crm_agenda_blocks (starts_at, ends_at);
