// Contador de consumo por cliente y por mes: respuestas de Axira, minutos de teléfono, minutos de Axira por voz,
// preguntas a Brain y mensajes de WhatsApp que Meta cobra.
// - Lógica pura: no toca la base de datos ni envía avisos. El CRM la usa para mostrar el consumo, avisar al 80 % y al 100 %
//   y preparar la factura del mes.
// - Precios y límites de la lista aprobada el 20-nov-2026 (plan Básico). Todo en centavos, sin IVU.

/** @typedef {"axira_responses" | "call_minutes" | "axira_voice_minutes" | "brain_questions" | "meta_service_messages"} Meter */

export const METERS = /** @type {const} */ (["axira_responses", "call_minutes", "axira_voice_minutes", "brain_questions", "meta_service_messages"]);

/** Lo que incluye el plan Básico al mes (lista 20-nov-2026). Meta regala 1,000 mensajes de servicio por número al mes. */
export const BASIC_LIMITS = { axira_responses: 500, call_minutes: 200, axira_voice_minutes: 50, brain_questions: 100, meta_service_messages: 1000 };

/** Cargo por unidad cuando se pasa sin paquete (centavos). Brain no cobra exceso: se detiene o se compra paquete. */
export const OVERAGE_CENTS = { axira_responses: 1, call_minutes: 2, axira_voice_minutes: 10, brain_questions: null, meta_service_messages: null };

/** Paquetes mensuales (lista 20-nov-2026). */
export const PACKS = {
  axira_responses: { key: "paquete-respuestas-axira", units: 1000, cents: 699 },
  call_minutes: { key: "paquete-minutos-telefono", units: 500, cents: 799 },
  axira_voice_minutes: { key: "paquete-axira-voz", units: 100, cents: 899 },
  brain_questions: { key: "paquete-preguntas-brain", units: 1000, cents: 499 },
};

export const ALERT_LEVELS = [80, 100];

/** Mes de facturación en hora de Puerto Rico, AAAA-MM. */
export function billingPeriod(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Puerto_Rico", year: "numeric", month: "2-digit" }).formatToParts(new Date(now));
  return `${parts.find((p) => p.type === "year").value}-${parts.find((p) => p.type === "month").value}`;
}

const int = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * Estado de un medidor.
 * @param {number} used
 * @param {number} included
 * @returns {{ used: number, included: number, remaining: number, over: number, pct: number, level: "ok" | "aviso" | "limite" | "exceso" }}
 */
export function meterStatus(used, included) {
  const u = int(used), inc = int(included);
  const pct = inc > 0 ? Math.round((u / inc) * 100) : (u > 0 ? 100 : 0);
  const over = Math.max(0, u - inc);
  const level = over > 0 ? "exceso" : u >= inc && inc > 0 ? "limite" : pct >= 80 ? "aviso" : "ok";
  return { used: u, included: inc, remaining: Math.max(0, inc - u), over, pct, level };
}

/**
 * Avisos que hay que mandar al subir de `before` a `after` (cada nivel una sola vez por mes).
 * @param {number} before
 * @param {number} after
 * @param {number} included
 * @returns {number[]} niveles cruzados, por ejemplo [80] o [80, 100]
 */
export function alertsCrossed(before, after, included) {
  const inc = int(included);
  if (inc === 0) return [];
  return ALERT_LEVELS.filter((lvl) => {
    const at = Math.ceil((inc * lvl) / 100);
    return int(before) < at && int(after) >= at;
  });
}

/**
 * Qué conviene cuando se pasa: pagar por unidad o un paquete.
 * @param {Meter} meter
 * @param {number} over unidades por encima de lo incluido
 */
export function cheapestOverage(meter, over) {
  const o = int(over);
  if (o === 0) return { mode: "none", cents: 0, packs: 0 };
  const unit = OVERAGE_CENTS[meter];
  const pack = PACKS[meter];
  const packs = pack ? Math.ceil(o / pack.units) : 0;
  const packCents = pack ? packs * pack.cents : null;
  const unitCents = unit != null ? o * unit : null;
  if (unitCents == null && packCents == null) return { mode: "meta", cents: null, packs: 0 };
  if (packCents != null && (unitCents == null || packCents < unitCents)) return { mode: "pack", cents: packCents, packs };
  return { mode: "unit", cents: unitCents, packs: 0 };
}

/**
 * Factura estimada del mes.
 * @param {{ planName?: string, planCents: number, usage: Partial<Record<Meter, number>>, limits?: Partial<Record<Meter, number>> }} input
 * @returns {{ lines: Array<{ key: string, label: string, detail: string, cents: number | null }>, subtotalCents: number, pendingMeta: boolean }}
 */
export function estimateInvoice(input) {
  const limits = { ...BASIC_LIMITS, ...(input.limits ?? {}) };
  const lines = [{ key: "plan", label: input.planName ?? "Plan Básico con Axira", detail: "Mensualidad", cents: int(input.planCents) }];
  const labels = {
    axira_responses: "Respuestas de Axira", call_minutes: "Minutos de teléfono", axira_voice_minutes: "Minutos de Axira por voz",
    brain_questions: "Preguntas a Brain", meta_service_messages: "Mensajes de WhatsApp que cobra Meta",
  };
  let pendingMeta = false;
  for (const m of METERS) {
    const s = meterStatus(input.usage?.[m] ?? 0, limits[m]);
    if (s.over === 0) continue;
    const best = cheapestOverage(m, s.over);
    if (best.mode === "meta") {
      pendingMeta = true;
      lines.push({ key: m, label: labels[m], detail: `${s.over} por encima de los ${s.included} gratis; se cobra lo que facture Meta`, cents: null });
    } else if (best.mode === "pack") {
      lines.push({ key: m, label: labels[m], detail: `${best.packs} paquete(s) de ${PACKS[m].units} (${s.over} por encima)`, cents: best.cents });
    } else {
      lines.push({ key: m, label: labels[m], detail: `${s.over} × $${(OVERAGE_CENTS[m] / 100).toFixed(2)}`, cents: best.cents });
    }
  }
  const subtotalCents = lines.reduce((n, l) => n + (l.cents ?? 0), 0);
  return { lines, subtotalCents, pendingMeta };
}
