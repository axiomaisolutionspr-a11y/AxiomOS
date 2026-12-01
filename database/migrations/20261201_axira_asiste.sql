-- Axira Asiste: copiloto interno del CRM.
-- ADITIVO: solo crea un esquema nuevo. No modifica ni borra tablas existentes.
-- Cada fila lleva tenant_id para mantener separada la información de cada empresa.
-- Restaurar: DROP SCHEMA axira_asiste CASCADE;  (no afecta prospectos ni mensajes)

CREATE SCHEMA IF NOT EXISTS axira_asiste;

-- Configuración y límites por empresa (módulo comercializable).
CREATE TABLE IF NOT EXISTS axira_asiste.settings (
  tenant_id        text PRIMARY KEY,
  enabled          boolean NOT NULL DEFAULT true,
  monthly_limit    integer NOT NULL DEFAULT 300 CHECK (monthly_limit >= 0),
  alert_ratio      numeric(3,2) NOT NULL DEFAULT 0.80 CHECK (alert_ratio > 0 AND alert_ratio <= 1),
  price_in_per_m   numeric(10,4) NOT NULL DEFAULT 0,   -- precio del modelo por millón de tokens de entrada (USD), para estimar costo
  price_out_per_m  numeric(10,4) NOT NULL DEFAULT 0,
  business_name    text NOT NULL DEFAULT 'AxiomAI Solutions',
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Auditoría de cada consulta (quién, qué cliente, qué recomendó, consumo). Nunca se envía al cliente.
CREATE TABLE IF NOT EXISTS axira_asiste.consultations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text NOT NULL,
  actor            text NOT NULL,
  actor_role       text NOT NULL,
  prospect_id      bigint,                    -- NULL = consulta general del negocio
  task             text NOT NULL CHECK (task IN ('consulta','revision','general')),
  mode             text NOT NULL CHECK (mode IN ('consulta','redaccion','supervision')),
  question         text NOT NULL,
  selected_refs    text[] NOT NULL DEFAULT '{}',
  request_hash     text NOT NULL,
  advice           jsonb,
  status           text NOT NULL CHECK (status IN ('ok','cached','error','blocked')),
  error            text,
  model            text,
  input_tokens     integer NOT NULL DEFAULT 0,
  output_tokens    integer NOT NULL DEFAULT 0,
  cost_usd         numeric(12,6) NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consultations_tenant_month ON axira_asiste.consultations (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS consultations_prospect ON axira_asiste.consultations (tenant_id, prospect_id, created_at DESC);
CREATE INDEX IF NOT EXISTS consultations_hash ON axira_asiste.consultations (tenant_id, request_hash, created_at DESC);

-- Borradores propuestos/editados/aprobados/enviados. El historial del cliente nunca se modifica.
CREATE TABLE IF NOT EXISTS axira_asiste.drafts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text NOT NULL,
  consultation_id  uuid REFERENCES axira_asiste.consultations(id),
  prospect_id      bigint NOT NULL,
  channel          text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  text             text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
  status           text NOT NULL DEFAULT 'borrador' CHECK (status IN ('borrador','aprobado','enviando','enviado','fallido','descartado')),
  approved_hash    text,
  approved_by      text,
  approved_at      timestamptz,
  send_key         text UNIQUE,              -- evita que el mismo borrador aprobado salga dos veces
  sent_at          timestamptz,
  provider_result  text,
  created_by       text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drafts_prospect ON axira_asiste.drafts (tenant_id, prospect_id, created_at DESC);

-- Registro de acciones (envíos, aprobaciones, correcciones) con identificador de operación.
CREATE TABLE IF NOT EXISTS axira_asiste.audit_log (
  id               bigserial PRIMARY KEY,
  operation_id     uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id        text NOT NULL,
  actor            text NOT NULL,
  actor_role       text NOT NULL,
  action           text NOT NULL,
  prospect_id      bigint,
  draft_id         uuid,
  consultation_id  uuid,
  channel          text,
  result           text NOT NULL,
  detail           jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_tenant ON axira_asiste.audit_log (tenant_id, created_at DESC);

-- Correcciones internas. Las generales NO cambian a Axira hasta que un administrador las aprueba.
CREATE TABLE IF NOT EXISTS axira_asiste.corrections (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text NOT NULL,
  prospect_id      bigint,
  message_ref      text,
  note             text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 2000),
  scope            text NOT NULL CHECK (scope IN ('cliente','general')),
  status           text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobada','rechazada')),
  created_by       text NOT NULL,
  reviewed_by      text,
  reviewed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Memoria controlada de la empresa: solo lo APROBADO se usa como fuente de verdad.
CREATE TABLE IF NOT EXISTS axira_asiste.knowledge (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('servicio','precio','politica','faq','estilo','argumento','respuesta_aprobada','preferencia_cliente')),
  prospect_id      bigint,                    -- solo para preferencias de un cliente concreto
  title            text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  body             text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  status           text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobada','archivada')),
  created_by       text NOT NULL,
  approved_by      text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_tenant ON axira_asiste.knowledge (tenant_id, status, kind);
