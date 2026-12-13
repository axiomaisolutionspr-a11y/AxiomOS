-- Inventario v2: identificación completa del vehículo y catálogo de referencia (año, marca, modelo, edición).
-- Aditiva e idempotente. Primero solo en QA; producción requiere autorización de Rolando.
-- Clasificación: "rama" (categoría general) + carrocería, según 49 CFR 565.12(b) / NHTSA vPIC (Body Class, Cab Type).

-- Rama y carrocería ampliadas
ALTER TABLE axiomos_commercial.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_body_type_check;
ALTER TABLE axiomos_commercial.inventory_items ADD CONSTRAINT inventory_items_body_type_check CHECK (body_type IS NULL OR body_type IN (
  'sedan', 'coupe', 'hatchback', 'wagon', 'convertible', 'suv', 'crossover', 'minivan', 'van_pasajeros', 'van_carga',
  'pickup', 'chasis_cabina', 'camion', 'motora', 'otro'));
ALTER TABLE axiomos_commercial.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_transmission_check;
ALTER TABLE axiomos_commercial.inventory_items ADD CONSTRAINT inventory_items_transmission_check CHECK (transmission IS NULL OR transmission IN ('automatica', 'estandar', 'cvt', 'doble_embrague'));

ALTER TABLE axiomos_commercial.inventory_items
  ADD COLUMN IF NOT EXISTS vin text NOT NULL DEFAULT '' CHECK (vin = '' OR vin ~ '^[A-HJ-NPR-Z0-9]{11,17}$'),
  ADD COLUMN IF NOT EXISTS edition text NOT NULL DEFAULT '' CHECK (char_length(edition) <= 60),
  ADD COLUMN IF NOT EXISTS category text CHECK (category IS NULL OR category IN ('carro', 'guagua', 'pickup', 'van', 'camion', 'utilitario', 'motora', 'otro')),
  ADD COLUMN IF NOT EXISTS cab_type text CHECK (cab_type IS NULL OR cab_type IN ('regular', 'extendida', 'doble')),
  ADD COLUMN IF NOT EXISTS doors integer CHECK (doors IS NULL OR doors BETWEEN 0 AND 6),
  ADD COLUMN IF NOT EXISTS seats integer CHECK (seats IS NULL OR seats BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS engine text NOT NULL DEFAULT '' CHECK (char_length(engine) <= 60),
  ADD COLUMN IF NOT EXISTS cylinders integer CHECK (cylinders IS NULL OR cylinders BETWEEN 0 AND 16),
  ADD COLUMN IF NOT EXISTS displacement_l numeric(3,1) CHECK (displacement_l IS NULL OR displacement_l BETWEEN 0 AND 15),
  ADD COLUMN IF NOT EXISTS horsepower integer CHECK (horsepower IS NULL OR horsepower BETWEEN 0 AND 2000),
  ADD COLUMN IF NOT EXISTS fuel text CHECK (fuel IS NULL OR fuel IN ('gasolina', 'diesel', 'hibrido', 'hibrido_enchufable', 'electrico', 'flex')),
  ADD COLUMN IF NOT EXISTS drivetrain text CHECK (drivetrain IS NULL OR drivetrain IN ('fwd', 'rwd', 'awd', '4x4')),
  ADD COLUMN IF NOT EXISTS interior_color text NOT NULL DEFAULT '' CHECK (char_length(interior_color) <= 40),
  ADD COLUMN IF NOT EXISTS vehicle_condition text CHECK (vehicle_condition IS NULL OR vehicle_condition IN ('nuevo', 'usado', 'certificado')),
  ADD COLUMN IF NOT EXISTS title_status text CHECK (title_status IS NULL OR title_status IN ('limpio', 'reconstruido', 'perdida_total', 'pendiente')),
  ADD COLUMN IF NOT EXISTS owners integer CHECK (owners IS NULL OR owners BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS accident_history text CHECK (accident_history IS NULL OR accident_history IN ('sin_accidentes', 'con_reporte', 'desconocido')),
  ADD COLUMN IF NOT EXISTS warranty text NOT NULL DEFAULT '' CHECK (char_length(warranty) <= 120),
  ADD COLUMN IF NOT EXISTS marbete text NOT NULL DEFAULT '' CHECK (char_length(marbete) <= 20),
  ADD COLUMN IF NOT EXISTS payment_term_months integer CHECK (payment_term_months IS NULL OR payment_term_months BETWEEN 6 AND 96),
  ADD COLUMN IF NOT EXISTS features text NOT NULL DEFAULT '' CHECK (char_length(features) <= 600),
  ADD COLUMN IF NOT EXISTS photo_url text NOT NULL DEFAULT '' CHECK (photo_url = '' OR photo_url ~ '^https://'),
  ADD COLUMN IF NOT EXISTS cost_cents integer CHECK (cost_cents IS NULL OR cost_cents BETWEEN 0 AND 100000000),
  ADD COLUMN IF NOT EXISTS arrived_on date NOT NULL DEFAULT CURRENT_DATE;
COMMENT ON COLUMN axiomos_commercial.inventory_items.cost_cents IS 'Costo de adquisición. PRIVADO: Axira nunca lo usa ni lo dice.';

-- Catálogo de referencia (año, marca, modelo, edición y especificaciones). Compartido, sin datos de clientes.
CREATE TABLE IF NOT EXISTS axiomos_commercial.vehicle_catalog (
  id bigserial PRIMARY KEY,
  year integer NOT NULL CHECK (year BETWEEN 1950 AND 2100),
  make text NOT NULL CHECK (char_length(make) BETWEEN 1 AND 60),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 120),
  edition text NOT NULL DEFAULT '' CHECK (char_length(edition) <= 60),
  category text CHECK (category IS NULL OR category IN ('carro', 'guagua', 'pickup', 'van', 'camion', 'utilitario', 'motora', 'otro')),
  body_type text,
  cab_type text,
  doors integer,
  seats integer,
  engine text NOT NULL DEFAULT '',
  cylinders integer,
  displacement_l numeric(3,1),
  horsepower integer,
  fuel text,
  drivetrain text,
  transmission text,
  source text NOT NULL CHECK (source IN ('nhtsa', 'excel', 'vin', 'inventario', 'manual')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_catalog_identity ON axiomos_commercial.vehicle_catalog (year, lower(make), lower(model), lower(edition));
CREATE INDEX IF NOT EXISTS vehicle_catalog_make_model ON axiomos_commercial.vehicle_catalog (lower(make), lower(model));

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['axiomos_offers_qa_reader', 'axiomos_commercial_reader'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT ON axiomos_commercial.vehicle_catalog TO %I', r);
    END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['axiomos_autopilot_qa_offer_writer', 'axiomos_commercial_writer'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT UPDATE (vin, edition, category, cab_type, doors, seats, engine, cylinders, displacement_l, horsepower, fuel, drivetrain, interior_color, vehicle_condition, title_status, owners, accident_history, warranty, marbete, payment_term_months, features, photo_url, cost_cents, arrived_on) ON axiomos_commercial.inventory_items TO %I', r);
      EXECUTE format('GRANT SELECT, INSERT ON axiomos_commercial.vehicle_catalog TO %I', r);
      EXECUTE format('GRANT USAGE ON SEQUENCE axiomos_commercial.vehicle_catalog_id_seq TO %I', r);
    END IF;
  END LOOP;
END $$;

-- En producción el esquema da DELETE/UPDATE por defecto al escritor: se quitan (sin borrar; catálogo solo se añade).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiomos_commercial_writer') THEN
    REVOKE DELETE, TRUNCATE ON axiomos_commercial.inventory_items, axiomos_commercial.vehicle_catalog FROM axiomos_commercial_writer;
    REVOKE UPDATE ON axiomos_commercial.vehicle_catalog FROM axiomos_commercial_writer;
  END IF;
END $$;
