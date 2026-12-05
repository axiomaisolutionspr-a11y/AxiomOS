-- Memoria de Axira para el dueño/equipo ("acuérdate…", "recuérdame…").
-- Aditiva: solo crea una tabla nueva. No toca datos existentes.
CREATE SCHEMA IF NOT EXISTS axira_asiste;

CREATE TABLE IF NOT EXISTS axira_asiste.owner_memory (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   text NOT NULL,
  text        text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  remind_at   timestamptz,                 -- si tiene hora, Axira lo avisa
  status      text NOT NULL DEFAULT 'activa' CHECK (status IN ('activa','hecha','borrada')),
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_memory_tenant ON axira_asiste.owner_memory (tenant_id, status, created_at DESC);
