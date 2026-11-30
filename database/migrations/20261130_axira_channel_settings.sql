-- Interruptor por canal para que Axira conteste sola (WhatsApp, Messenger, Instagram).
-- Aditivo: no toca tablas existentes. Sin filas = comportamiento actual (Axira contesta).
CREATE TABLE IF NOT EXISTS axira_channel_settings (
  channel     text PRIMARY KEY CHECK (channel IN ('whatsapp','messenger','instagram')),
  auto_reply  boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
