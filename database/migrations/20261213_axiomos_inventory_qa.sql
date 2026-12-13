-- Inventario del negocio para Axira (autos, productos, accesorios y servicios).
-- Aditiva e idempotente. Probada primero solo en QA (axiomos_offers_qa); producción requiere autorización de Rolando.
-- RLS por axiomos.tenant_id (FORCE) y permisos solo a roles que ya existen. Sin DELETE: lo vendido se marca "vendido".
CREATE SCHEMA IF NOT EXISTS axiomos_commercial;

CREATE TABLE IF NOT EXISTS axiomos_commercial.inventory_items (
  id bigserial PRIMARY KEY,
  tenant_id text NOT NULL CHECK (tenant_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  kind text NOT NULL DEFAULT 'vehiculo' CHECK (kind IN ('vehiculo', 'producto', 'accesorio', 'servicio')),
  body_type text CHECK (body_type IS NULL OR body_type IN ('sedan', 'suv', 'pickup', 'van', 'coupe', 'hatchback', 'motora', 'otro')),
  make text NOT NULL DEFAULT '' CHECK (char_length(make) <= 60),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 120),
  year integer CHECK (year IS NULL OR year BETWEEN 1950 AND 2100),
  mileage integer CHECK (mileage IS NULL OR mileage BETWEEN 0 AND 2000000),
  color text NOT NULL DEFAULT '' CHECK (char_length(color) <= 40),
  transmission text CHECK (transmission IS NULL OR transmission IN ('automatica', 'estandar')),
  price_cents integer CHECK (price_cents IS NULL OR price_cents BETWEEN 0 AND 100000000),
  down_payment_cents integer CHECK (down_payment_cents IS NULL OR down_payment_cents BETWEEN 0 AND 100000000),
  monthly_payment_cents integer CHECK (monthly_payment_cents IS NULL OR monthly_payment_cents BETWEEN 0 AND 10000000),
  financing boolean,
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
  stock_number text NOT NULL DEFAULT '' CHECK (char_length(stock_number) <= 40),
  status text NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible', 'apartado', 'vendido')),
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_items_tenant_status ON axiomos_commercial.inventory_items (tenant_id, status, updated_at DESC);

ALTER TABLE axiomos_commercial.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE axiomos_commercial.inventory_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_items_tenant ON axiomos_commercial.inventory_items;
CREATE POLICY inventory_items_tenant ON axiomos_commercial.inventory_items
  USING (tenant_id = current_setting('axiomos.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('axiomos.tenant_id', true));

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['axiomos_offers_qa_reader', 'axiomos_commercial_reader'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA axiomos_commercial TO %I', r);
      EXECUTE format('GRANT SELECT ON axiomos_commercial.inventory_items TO %I', r);
    END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['axiomos_autopilot_qa_offer_writer', 'axiomos_commercial_writer'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA axiomos_commercial TO %I', r);
      EXECUTE format('GRANT SELECT, INSERT ON axiomos_commercial.inventory_items TO %I', r);
      EXECUTE format('GRANT UPDATE (kind, body_type, make, model, year, mileage, color, transmission, price_cents, down_payment_cents, monthly_payment_cents, financing, description, stock_number, status, updated_by, updated_at, status_changed_at) ON axiomos_commercial.inventory_items TO %I', r);
      EXECUTE format('GRANT USAGE ON SEQUENCE axiomos_commercial.inventory_items_id_seq TO %I', r);
    END IF;
  END LOOP;
END $$;
