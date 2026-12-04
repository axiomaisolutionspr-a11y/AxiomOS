import test from "node:test";
import assert from "node:assert/strict";
import { alertsCrossed, billingPeriod, cheapestOverage, estimateInvoice, meterStatus } from "../app/lib/axira-usage.js";

test("mes de facturación en hora de Puerto Rico", () => {
  // 1 dic 2026 02:00 UTC = 30 nov 22:00 en PR
  assert.equal(billingPeriod(Date.UTC(2026, 11, 1, 2)), "2026-11");
});

test("estado del medidor por niveles", () => {
  assert.equal(meterStatus(100, 500).level, "ok");
  assert.equal(meterStatus(400, 500).level, "aviso");
  assert.equal(meterStatus(500, 500).level, "limite");
  const s = meterStatus(530, 500);
  assert.equal(s.level, "exceso");
  assert.equal(s.over, 30);
  assert.equal(s.remaining, 0);
});

test("avisos al 80 % y al 100 %, una sola vez", () => {
  assert.deepEqual(alertsCrossed(399, 400, 500), [80]);
  assert.deepEqual(alertsCrossed(400, 450, 500), []);
  assert.deepEqual(alertsCrossed(390, 510, 500), [80, 100]);
  assert.deepEqual(alertsCrossed(500, 520, 500), []);
});

test("exceso de respuestas: por unidad si es poco, paquete si sale más barato", () => {
  assert.deepEqual(cheapestOverage("axira_responses", 30), { mode: "unit", cents: 30, packs: 0 });
  assert.deepEqual(cheapestOverage("axira_responses", 900), { mode: "pack", cents: 699, packs: 1 });
  assert.equal(cheapestOverage("meta_service_messages", 10).mode, "meta");
});

test("factura del mes: plan + excesos, sin IVU", () => {
  const inv = estimateInvoice({ planCents: 999, usage: { axira_responses: 530, call_minutes: 210, axira_voice_minutes: 20, meta_service_messages: 530 } });
  assert.equal(inv.lines[0].cents, 999);
  assert.equal(inv.lines.find((l) => l.key === "axira_responses").cents, 30);
  assert.equal(inv.lines.find((l) => l.key === "call_minutes").cents, 20);
  assert.equal(inv.subtotalCents, 1049);
  assert.equal(inv.pendingMeta, false);
});
