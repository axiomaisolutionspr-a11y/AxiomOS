import assert from "node:assert/strict";
import test from "node:test";
import { buildCommandContext, noFollowupMap, toCommandResults, NO_FOLLOWUP } from "../app/lib/axira-command-ai.mjs";
import { followUpDecision } from "../app/lib/axira-followups.mjs";
import { historyLine } from "../app/lib/crm/history.mjs";

const memory = [
  { text: "[clasificacion:57] error (Luis Carro), indicado por el dueño" },
  { text: "[clasificacion:141] prueba (Miriam Ocasio), indicado por el dueño" },
  { text: "[clasificacion:9] interesado (Ana), indicado por el dueño" },
  { text: "[clasificacion:9] spam (Ana), indicado por el dueño" }, // más vieja: no manda
];

test("los marcados como prueba o error no reciben seguimiento; la marca más reciente manda", () => {
  const m = noFollowupMap(memory);
  assert.equal(m.get("57"), "Mensaje por error");
  assert.equal(m.get("141"), "Contacto de prueba");
  assert.equal(m.has("9"), false);
  assert.ok(NO_FOLLOWUP.has("prueba"));
});

const snap = {
  today: "2026-12-06", todayDow: 0, nowMinutes: 15 * 60 + 20, memory,
  prospects: [{ id: "277", name: "Samuel", stage: "Nuevo" }, { id: "107", name: "Alex Feliciano", stage: "Seguimiento" }, { id: "57", name: "Luis Carro", stage: "Interesado" }],
  appointments: [], followups: [{ prospectId: "57", dueInHours: -40, task: "Dar seguimiento" }],
  threads: [{ prospectId: "277", lastFrom: "client", unread: 2, waHoursLeft: 23 }, { prospectId: "107", lastFrom: "client", unread: 0, waHoursLeft: null }],
  activity: [{ prospectId: "277", channel: "WhatsApp", text: "[Imagen recibida] foto", hoursAgo: 0, when: "dom 6 dic 2:46 p. m." }],
};

test("Axira ve lo que entró hoy y si se puede escribir por WhatsApp", () => {
  const ctx = buildCommandContext(snap);
  assert.match(ctx, /ACTIVIDAD RECIENTE[\s\S]*dom 6 dic 2:46 p\. m\. · WhatsApp · \[277\] Samuel/);
  assert.match(ctx, /\[277\] Samuel[^\n]*WhatsApp ABIERTO \(quedan 23 h/);
  assert.match(ctx, /\[107\] Alex Feliciano[^\n]*WhatsApp CERRADO/);
  assert.match(ctx, /\[57\] Luis Carro[\s\S]*NO darle seguimiento/);
});

test("sin actividad lo dice claro", () => {
  assert.match(buildCommandContext({ ...snap, activity: [] }), /no entró nada/);
});

test("no propone escribirle a quien tiene la ventana de 24 h cerrada", () => {
  const out = toCommandResults({ respuesta: "Te propongo escribirles.", puntos: [], clasificaciones: [], recordar: [], preferencias: [], correcciones: [], aclaracion: null,
    acciones: [{ type: "send_message", prospectId: "107", text: "Hola" }, { type: "send_message", prospectId: "277", text: "Hola Samuel" }] }, snap);
  const plan = out.results.find((r) => r.kind === "plan");
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].action.prospectId, "277");
  assert.ok(out.results[0].lines.some((l) => /Alex Feliciano.*24 horas/.test(l)));
});

test("el seguimiento automático se salta a los marcados", () => {
  const conv = { last_user_text: "hola", identity: "19395550000" };
  assert.equal(followUpDecision(conv, { doNotFollow: true }).reason, "marcado_sin_seguimiento");
  assert.equal(followUpDecision(conv, {}).send, true);
});

test("el historial del prospecto lleva fecha y quién lo hizo", () => {
  const line = historyLine("Etapa cambiada a Interesado.", new Date("2026-12-06T19:30:00Z"), "Axira");
  assert.match(line, /^\[6 dic\.?, 3:30\s?p\.\s?m\.\] Axira: Etapa cambiada a Interesado\.$/);
});
