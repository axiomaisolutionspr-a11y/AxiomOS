-- Seguimiento automático de Axira (WhatsApp primero).
-- Aditivo: agrega un interruptor apagado por defecto y una bitácora. No toca datos existentes.
ALTER TABLE axira_channel_settings
  ADD COLUMN IF NOT EXISTS follow_up boolean NOT NULL DEFAULT false;

-- Una fila por seguimiento intentado. La llave única garantiza como máximo
-- un seguimiento por cada mensaje del cliente (no se repite ni se insiste).
CREATE TABLE IF NOT EXISTS axira_followups (
  id              bigserial PRIMARY KEY,
  channel         text NOT NULL,
  conversation_key text NOT NULL,
  recipient       text NOT NULL,
  after_user_at   timestamptz NOT NULL,
  status          text NOT NULL CHECK (status IN ('sending','sent','failed')),
  message         text NOT NULL,
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel, conversation_key, after_user_at)
);
