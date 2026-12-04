import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { accessLabel, accessState, stripeSignatureOk, trialEndsAt } from "../app/lib/feature-access.mjs";

const now = new Date("2026-12-04T19:00:00Z");
const day = 86_400_000;
const t = "cliente-chris";

test("AxiomAI no paga su propio CRM", () => {
  assert.equal(accessState(null, { now }).state, "included");
});

test("primer uso: 30 días gratis", () => {
  assert.equal(accessState(null, { tenant: t, now }).state, "new");
  const s = accessState({ status: "trial", trial_ends_at: trialEndsAt(now) }, { tenant: t, now: new Date(now.getTime() + 2 * day) });
  assert.deepEqual([s.state, s.daysLeft, s.usable], ["trial", 28, true]);
  assert.equal(accessLabel(s), "Prueba gratis · quedan 28 días");
});

test("al acabar la prueba se bloquea y pide renovar", () => {
  const s = accessState({ status: "trial", trial_ends_at: trialEndsAt(now) }, { tenant: t, now: new Date(now.getTime() + 31 * day) });
  assert.deepEqual([s.state, s.usable], ["expired", false]);
  assert.match(accessLabel(s), /\$7\.99\/mes/);
});

test("pagado: activo hasta el fin del período, con 3 días de gracia si falla el cobro", () => {
  const paid = new Date(now.getTime() + 20 * day);
  assert.equal(accessState({ status: "active", paid_until: paid }, { tenant: t, now }).state, "active");
  assert.equal(accessState({ status: "active", paid_until: paid }, { tenant: t, now: new Date(paid.getTime() + day) }).state, "past_due");
  assert.equal(accessState({ status: "active", paid_until: paid }, { tenant: t, now: new Date(paid.getTime() + 5 * day) }).usable, false);
});

test("firma de Stripe", () => {
  const secret = "whsec_prueba"; const body = '{"id":"evt_1"}'; const ts = 1796412000;
  const h = (p) => createHmac("sha256", secret).update(p).digest("hex");
  const header = `t=${ts},v1=${h(`${ts}.${body}`)}`;
  assert.equal(stripeSignatureOk(header, body, h, ts + 10), true);
  assert.equal(stripeSignatureOk(header, body + " ", h, ts + 10), false);
  assert.equal(stripeSignatureOk(header, body, h, ts + 1000), false);
});
