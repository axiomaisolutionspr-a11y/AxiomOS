-- Mensajes en espera: cuando pasaron más de 24 h, el CRM envía la plantilla aprobada y guarda aquí el mensaje
-- del dueño (por ejemplo, con los precios). Sale solo cuando el cliente contesta (se abre la ventana de 24 h).
-- Aditivo: no toca tablas existentes.
CREATE TABLE IF NOT EXISTS whatsapp_pending_messages (
  id bigserial PRIMARY KEY,
  prospect_id bigint NOT NULL,
  phone_key text NOT NULL,          -- últimos 10 dígitos
  message text NOT NULL,
  created_by text NOT NULL DEFAULT 'Propietario (PIN del CRM)',
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  canceled_at timestamptz,
  cancel_reason text
);
CREATE INDEX IF NOT EXISTS whatsapp_pending_open_idx ON whatsapp_pending_messages (phone_key) WHERE sent_at IS NULL AND canceled_at IS NULL;
