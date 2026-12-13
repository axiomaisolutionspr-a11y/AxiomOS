// Inventario del negocio — acceso a datos. Cada consulta corre en una transacción que fija
// axiomos.tenant_id (RLS) y además filtra por tenant_id. Nunca borra: lo vendido queda marcado "vendido".
import { AXIOMAI_TENANT, inTenant, neonCatalogDb } from "./axira-catalog-store.js";
import { commercialOffersDatabase } from "./axira-offers-store.js";

export const INVENTORY_TENANT = AXIOMAI_TENANT;
const TABLE = "axiomos_commercial.inventory_items";
const COLUMNS = `id::text, kind, body_type, make, model, year, mileage, color, transmission, price_cents,
  down_payment_cents, monthly_payment_cents, financing, description, stock_number, status,
  TO_CHAR(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at`;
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
  return { ...row, year: int(row.year), mileage: int(row.mileage), price_cents: int(row.price_cents),
    down_payment_cents: int(row.down_payment_cents), monthly_payment_cents: int(row.monthly_payment_cents) };
}

const params = (v) => [v.kind, v.bodyType, v.make, v.model, v.year, v.mileage, v.color, v.transmission, v.price,
  v.downPayment, v.monthlyPayment, v.financing, v.description, v.stockNumber, v.status];

export async function createInventoryItem(db, tenant, value, actor) {
  const [rows] = await inTenant(db, tenant, [{
    text: `INSERT INTO ${TABLE} (tenant_id, kind, body_type, make, model, year, mileage, color, transmission, price_cents,
        down_payment_cents, monthly_payment_cents, financing, description, stock_number, status, created_by, updated_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
      RETURNING id::text`,
    params: [tenant, ...params(value), actor],
  }]);
  return rows[0];
}

export async function updateInventoryItem(db, tenant, id, value, actor) {
  if (!ID_RE.test(String(id))) throw Object.assign(new Error("unidad inválida"), { code: "ID" });
  const [rows] = await inTenant(db, tenant, [{
    text: `UPDATE ${TABLE} SET kind = $3, body_type = $4, make = $5, model = $6, year = $7, mileage = $8, color = $9,
        transmission = $10, price_cents = $11, down_payment_cents = $12, monthly_payment_cents = $13, financing = $14,
        description = $15, stock_number = $16,
        status_changed_at = CASE WHEN status <> $17 THEN now() ELSE status_changed_at END,
        status = $17, updated_by = $18, updated_at = now()
      WHERE tenant_id = $1 AND id = $2::bigint RETURNING id::text`,
    params: [tenant, id, ...params(value), actor],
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
