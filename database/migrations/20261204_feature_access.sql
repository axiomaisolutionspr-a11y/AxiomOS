-- Funciones que se cobran aparte (por ahora "Hablar con Axira": 30 días gratis y luego $7.99/mes).
-- Aditiva: no toca prospectos, mensajes ni citas.
-- Restaurar: DROP TABLE axiomos_commercial.feature_access;
CREATE SCHEMA IF NOT EXISTS axiomos_commercial;
CREATE TABLE IF NOT EXISTS axiomos_commercial.feature_access (
  tenant_id               text        NOT NULL,
  feature                 text        NOT NULL,
  status                  text        NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','canceled')),
  trial_started_at        timestamptz NOT NULL DEFAULT NOW(),
  trial_ends_at           timestamptz NOT NULL,
  paid_until              timestamptz,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  updated_at              timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, feature)
);
CREATE INDEX IF NOT EXISTS feature_access_subscription ON axiomos_commercial.feature_access (stripe_subscription_id);
-- Eventos de Stripe ya procesados (para no aplicar dos veces el mismo).
CREATE TABLE IF NOT EXISTS axiomos_commercial.stripe_events (
  id          text PRIMARY KEY,
  type        text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT NOW()
);
