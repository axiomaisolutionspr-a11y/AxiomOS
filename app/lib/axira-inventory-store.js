// Inventario del negocio — acceso a datos. Cada consulta corre en una transacción que fija
// axiomos.tenant_id (RLS) y además filtra por tenant_id. Nunca borra: lo vendido queda marcado "vendido".
import { AXIOMAI_TENANT, inTenant, neonCatalogDb } from "./axira-catalog-store.js";
import { commercialOffersDatabase } from "./axira-offers-store.js";

export const INVENTORY_TENANT = AXIOMAI_TENANT;
const TABLE = "axiomos_commercial.inventory_items";
const COLUMNS = `id::text, kind, vin, make, model, edition, year, category, body_type, cab_type, doors, seats, engine, cylinders,
  displacement_l::float8 AS displacement_l, horsepower, fuel, drivetrain, transmission, mileage, color, interior_color,
  vehicle_condition AS condition, title_status, owners, accident_history, warranty, marbete, price_cents, down_payment_cents,
  monthly_payment_cents, payment_term_months, financing, features, description, photo_url, cost_cents, stock_number, status,
  TO_CHAR(arrived_on, 'YYYY-MM-DD') AS arrived_on, (CURRENT_DATE - arrived_on) AS days_in_stock,
  TO_CHAR(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at`;
// Columnas que escribe el formulario, en el mismo orden que values().
const FIELDS = ["kind", "vin", "make", "model", "edition", "year", "category", "body_type", "cab_type", "doors", "seats", "engine",
  "cylinders", "displacement_l", "horsepower", "fuel", "drivetrain", "transmission", "mileage", "color", "interior_color",
  "vehicle_condition", "title_status", "owners", "accident_history", "warranty", "marbete", "price_cents", "down_payment_cents",
  "monthly_payment_cents", "payment_term_months", "financing", "features", "description", "photo_url", "cost_cents",
  "stock_number", "status"];
const values = (v) => [v.kind, v.vin, v.make, v.model, v.edition, v.year, v.category, v.bodyType, v.cabType, v.doors, v.seats,
  v.engine, v.cylinders, v.displacementL, v.horsepower, v.fuel, v.drivetrain, v.transmission, v.mileage, v.color, v.interiorColor,
  v.condition, v.titleStatus, v.owners, v.accidentHistory, v.warranty, v.marbete, v.price, v.downPayment, v.monthlyPayment,
  v.paymentTermMonths, v.financing, v.features, v.description, v.photoUrl, v.cost, v.stockNumber, v.status];
const ID_RE = /^\d{1,18}$/;

/**
 * Lector para Axira. En producción solo con AXIRA_INVENTORY_ENABLED=true (hoy no existe: no cambia nada);
 * en vistas de prueba solo donde ya está encendido el Centro Comercial de QA (base aislada).
 */
export function axiraInventoryReader(env = process.env) {
  if (env.VERCEL_ENV === "production" && env.AXIRA_INVENTORY_ENABLED !== "true") return null;
  if (env.VERCEL_ENV === "preview" && env.AXIRA_CATALOG_QA_ENABLED !== "true") return null;
  if (env.VERCEL_ENV !== "production" && env.VERCEL_ENV !== "preview") return null;
  return neonCatalogDb(commercialOffersDatabase(env));
}

export async function loadInventory(db, tenant = INVENTORY_TENANT, { includeSold = false } = {}) {
  if (!db) return { status: "unavailable", items: [] };
  try {
    const [items] = await inTenant(db, tenant, [{
      text: `SELECT ${COLUMNS} FROM ${TABLE}
        WHERE tenant_id = $1 AND ($2::boolean OR status <> 'vendido')
        ORDER BY (status = 'vendido'), kind <> 'vehiculo', updated_at DESC, id DESC LIMIT 300`,
      params: [tenant, includeSold],
    }]);
    return { status: "ok", items: items.map(normalizeRow) };
  } catch (error) {
    console.error("AXIRA_INVENTORY_READ_FAILED", error?.code ?? "unknown");
    return { status: "unavailable", items: [] };
  }
}

function normalizeRow(row) {
  const int = (v) => (v === null || v === undefined ? null : Number(v));
  const out = { ...row };
  for (const k of ["year", "mileage", "doors", "seats", "cylinders", "horsepower", "owners", "price_cents", "down_payment_cents",
    "monthly_payment_cents", "payment_term_months", "cost_cents", "days_in_stock"]) out[k] = int(row[k]);
  out.displacement_l = row.displacement_l === null || row.displacement_l === undefined ? null : Number(row.displacement_l);
  return out;
}

export async function createInventoryItem(db, tenant, value, actor) {
  const cols = [...FIELDS, "arrived_on", "created_by", "updated_by"];
  const vals = [...values(value), value.arrivedOn];
  const placeholders = vals.map((_, i) => `$${i + 2}`);
  placeholders[FIELDS.length] = `COALESCE($${FIELDS.length + 2}::date, CURRENT_DATE)`;
  const actorParam = `$${vals.length + 2}`;
  const [rows] = await inTenant(db, tenant, [{
    text: `INSERT INTO ${TABLE} (tenant_id, ${cols.join(", ")})
      VALUES ($1, ${placeholders.join(", ")}, ${actorParam}, ${actorParam}) RETURNING id::text`,
    params: [tenant, ...vals, actor],
  }]);
  return rows[0];
}

export async function updateInventoryItem(db, tenant, id, value, actor) {
  if (!ID_RE.test(String(id))) throw Object.assign(new Error("unidad inválida"), { code: "ID" });
  const vals = values(value);
  const sets = FIELDS.map((c, i) => `${c} = $${i + 3}`);
  const statusParam = `$${FIELDS.indexOf("status") + 3}`;
  const arrivedParam = `$${vals.length + 3}`, actorParam = `$${vals.length + 4}`;
  const [rows] = await inTenant(db, tenant, [{
    text: `UPDATE ${TABLE} SET status_changed_at = CASE WHEN status <> ${statusParam} THEN now() ELSE status_changed_at END,
        ${sets.join(", ")}, arrived_on = COALESCE(${arrivedParam}::date, arrived_on), updated_by = ${actorParam}, updated_at = now()
      WHERE tenant_id = $1 AND id = $2::bigint RETURNING id::text`,
    params: [tenant, id, ...vals, value.arrivedOn, actor],
  }]);
  if (!rows[0]) throw Object.assign(new Error("No se encontró la unidad."), { code: "NOT_FOUND" });
  return rows[0];
}

export async function setInventoryStatus(db, tenant, id, status, actor) {
  if (!ID_RE.test(String(id))) throw Object.assign(new Error("unidad inválida"), { code: "ID" });
  if (!["disponible", "apartado", "vendido"].includes(status)) throw Object.assign(new Error("estado inválido"), { code: "STATUS" });
  const [rows] = await inTenant(db, tenant, [{
    text: `UPDATE ${TABLE} SET status = $3, status_changed_at = now(), updated_by = $4, updated_at = now()
      WHERE tenant_id = $1 AND id = $2::bigint RETURNING id::text`,
    params: [tenant, id, status, actor],
  }]);
  if (!rows[0]) throw Object.assign(new Error("No se encontró la unidad."), { code: "NOT_FOUND" });
  return rows[0];
}

// ---------- Catálogo de referencia: año, marca, modelo, edición y especificaciones ----------
const CATALOG = "axiomos_commercial.vehicle_catalog";

/** Guarda una identificación en el catálogo (si ya existe ese año/marca/modelo/edición, no hace nada). */
export async function addToCatalog(db, v, source) {
  if (!db || !v?.make || !v?.model || !Number.isInteger(v?.year)) return;
  await db.run(`INSERT INTO ${CATALOG} (year, make, model, edition, category, body_type, cab_type, doors, seats, engine, cylinders,
      displacement_l, horsepower, fuel, drivetrain, transmission, source)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
    ON CONFLICT (year, lower(make), lower(model), lower(edition)) DO NOTHING`,
  [v.year, v.make, v.model, v.edition ?? "", v.category ?? null, v.bodyType ?? null, v.cabType ?? null, v.doors ?? null,
    v.seats ?? null, v.engine ?? "", v.cylinders ?? null, v.displacementL ?? null, v.horsepower ?? null, v.fuel ?? null,
    v.drivetrain ?? null, v.transmission ?? null, source]);
}

/** Sugerencias para el formulario: marcas, modelos y ediciones conocidas. */
export async function catalogSuggestions(db, { make = "" } = {}) {
  if (!db) return { makes: [], models: [], editions: [], total: 0 };
  try {
    const [makes, models, editions, total] = await Promise.all([
      db.run(`SELECT DISTINCT make FROM ${CATALOG} ORDER BY make LIMIT 400`, []),
      db.run(`SELECT DISTINCT model FROM ${CATALOG} WHERE ($1 = '' OR lower(make) = lower($1)) ORDER BY model LIMIT 1500`, [make]),
      db.run(`SELECT DISTINCT edition FROM ${CATALOG} WHERE edition <> '' AND ($1 = '' OR lower(make) = lower($1)) ORDER BY edition LIMIT 800`, [make]),
      db.run(`SELECT count(*)::int AS n FROM ${CATALOG}`, []),
    ]);
    return { makes: makes.map((r) => r.make), models: models.map((r) => r.model), editions: editions.map((r) => r.edition), total: total[0]?.n ?? 0 };
  } catch (error) {
    console.error("VEHICLE_CATALOG_READ_FAILED", error?.code ?? "unknown");
    return { makes: [], models: [], editions: [], total: 0 };
  }
}

/** Busca un año/marca/modelo (y edición) en el catálogo para llenar las especificaciones. */
export async function findInCatalog(db, { year, make, model, edition = "" }) {
  if (!db || !make || !model) return null;
  const rows = await db.run(`SELECT year, make, model, edition, category, body_type, cab_type, doors, seats, engine, cylinders,
      displacement_l::float8 AS displacement_l, horsepower, fuel, drivetrain, transmission
    FROM ${CATALOG} WHERE lower(make) = lower($1) AND lower(model) = lower($2) AND ($3::int IS NULL OR year = $3)
    ORDER BY (lower(edition) = lower($4)) DESC, year DESC LIMIT 1`, [make, model, year ?? null, edition]);
  return rows[0] ?? null;
}

/** Identifica un VIN con la base pública de NHTSA (vPIC). No necesita clave. */
export async function decodeVin(vin, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const res = await fetchImpl(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`,
    { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
  if (!res.ok) throw Object.assign(new Error("NHTSA no respondió"), { code: "VPIC_HTTP" });
  const data = await res.json();
  return data?.Results?.[0] ?? null;
}
