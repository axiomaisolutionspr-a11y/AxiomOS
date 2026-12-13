// Pruebas de aceptación de Axira (reporte de Alex, 5-dic-2026). Sin red: simulan la respuesta del modelo
// y comprueban lo que el sistema hace con ella. La calidad del modelo en vivo se verifica aparte (docs/axira/PRUEBAS.md).
import assert from "node:assert/strict";
import test from "node:test";
import { buildCommandContext, historyInput, isSimpleCommand, splitMemory, toCommandResults, memoryText } from "../app/lib/axira-command-ai.mjs";

const snap = {
  today: "2026-12-07", todayDow: 1, nowMinutes: 600,
  prospects: [
    { id: "c1", name: "Luis Rivera", stage: "Interesado", notes: "Quiere CRM para 3 tiendas", request: "Precio plan Pro" },
    { id: "c2", name: "Ana Soto", stage: "Nuevo" },
    { id: "c3", name: "Pedro Error", stage: "Nuevo" },
  ],
  appointments: [],
  followups: [{ prospectId: "c3", dueInHours: -2, task: "Llamar" }],
  threads: [
    { prospectId: "c1", unread: 1, lastFrom: "client", recent: [{ from: "nosotros", text: "El Pro es $29.99", hoursAgo: 30 }, { from: "cliente", text: "Perfecto, ¿cuándo podemos hacer la demo?", hoursAgo: 2 }] },
    { prospectId: "c2", unread: 1, lastFrom: "client", recent: [{ from: "cliente", text: "Hola, solo curioseando qué hacen", hoursAgo: 5 }] },
    { prospectId: "c3", unread: 1, lastFrom: "client", recent: [{ from: "cliente", text: "Perdón, número equivocado", hoursAgo: 8 }] },
  ],
};

test("A1 · las preguntas y correcciones van a la IA; las reglas fijas ya no contestan siempre lo mismo", () => {
  for (const q of ["¿A quién le damos seguimiento hoy?", "a quien le doy seguimiento", "no incluyas a los curiosos", "dame los que de verdad quieren comprar", "organízame el día", "¿Qué es un CRM?"])
    assert.equal(isSimpleCommand(q), false, q);
  for (const q of ["pasa a Luis a Interesado", "agenda a Ana mañana a las 10", "cancela la cita de Pedro"]) assert.equal(isSimpleCommand(q), true, q);
});

test("A2 · la IA ve la conversación completa de cada contacto, sus notas y lo que pidió", () => {
  const ctx = buildCommandContext(snap);
  assert.match(ctx, /cuándo podemos hacer la demo/);
  assert.match(ctx, /El Pro es \$29.99/);
  assert.match(ctx, /solo curioseando/);
  assert.match(ctx, /número equivocado/);
  assert.match(ctx, /notas: Quiere CRM para 3 tiendas/);
});

test("A3 · el historial se manda en orden y con los roles correctos (recuerda el contexto)", () => {
  const h = historyInput([{ role: "user", text: "¿A quién le doy seguimiento?" }, { role: "axira", text: "A Luis, Ana y Pedro." }, { role: "user", text: "No incluyas a los curiosos" }]);
  assert.deepEqual(h.map((x) => x.role), ["user", "assistant", "user"]);
  assert.equal(h[1].content, "A Luis, Ana y Pedro.");
});

test("A4 · una corrección del dueño se guarda y desde ese momento manda: no más mensajes ni seguimientos a ese contacto", () => {
  const out = toCommandResults({
    respuesta: "Entendido, saco a Ana: solo estaba curioseando.", puntos: [], aclaracion: null,
    clasificaciones: [{ prospectId: "c2", clase: "interesado", confianza: "media", evidencia: "Hola", siguiente: "Llamarla" }],
    acciones: [
      { type: "send_message", prospectId: "c2", appointmentId: null, stage: null, text: "Hola Ana, ¿te interesa una demo?", dayOffset: null, time: null },
      { type: "create_followup", prospectId: "c1", appointmentId: null, stage: null, text: "Coordinar demo", dayOffset: 0, time: "14:00" },
    ],
    recordar: [], preferencias: ["Nunca incluyas a los curiosos en los seguimientos"], correcciones: [{ prospectId: "c2", clase: "curioso" }],
  }, snap);
  const plan = out.results.find((r) => r.kind === "plan");
  assert.equal(plan.steps.length, 1, "el mensaje a Ana se descarta");
  assert.equal(plan.steps[0].action.prospectId, "c1");
  assert.match(plan.warnings[0], /clasificación tuya/);
  const ana = out.leads.find((l) => l.prospectId === "c2");
  assert.equal(ana.clase, "curioso"); assert.equal(ana.siguiente, null); assert.equal(ana.byOwner, true);
  const saved = out.remember.map((r) => r.text);
  assert.ok(saved.includes(memoryText.preference("Nunca incluyas a los curiosos en los seguimientos")));
  assert.ok(saved.some((t) => t.startsWith("[clasificacion:c2] curioso")));
});

test("A5 · en la próxima pregunta, la corrección guardada vuelve a la IA y bloquea seguimientos aunque la IA se equivoque", () => {
  const memory = [{ text: memoryText.classification("c2", "curioso", "Ana Soto") }, { text: memoryText.preference("Contéstame corto") }, { text: "Pagar el IVU el viernes" }];
  const { prefs, classes, notes } = splitMemory(memory);
  assert.deepEqual(prefs, ["Contéstame corto"]); assert.equal(classes.get("c2"), "curioso"); assert.equal(notes.length, 1);
  const ctx = buildCommandContext({ ...snap, memory });
  assert.match(ctx, /PREFERENCIAS DEL DUEÑO[\s\S]*Contéstame corto/);
  assert.match(ctx, /\[c2\] Ana Soto .*CLASIFICACIÓN DEL DUEÑO: Curioso/);
  const out = toCommandResults({ respuesta: "Dale seguimiento a Ana.", puntos: [], aclaracion: null, clasificaciones: [], recordar: [], preferencias: [], correcciones: [],
    acciones: [{ type: "create_followup", prospectId: "c2", appointmentId: null, stage: null, text: "Llamar", dayOffset: 0, time: "10:00" }] }, { ...snap, memory });
  assert.equal(out.results.some((r) => r.kind === "plan"), false);
});

test("A6 · mensajes por error y spam: la clasificación sale con evidencia y sin próxima acción", () => {
  const out = toCommandResults({ respuesta: "Solo Luis tiene intención real.", puntos: [], aclaracion: null, acciones: [], recordar: [], preferencias: [], correcciones: [],
    clasificaciones: [
      { prospectId: "c1", clase: "alta_intencion", confianza: "alta", evidencia: "¿cuándo podemos hacer la demo?", siguiente: "Agendar demo" },
      { prospectId: "c3", clase: "error", confianza: "alta", evidencia: "Perdón, número equivocado", siguiente: "Llamar" },
    ] }, snap);
  const pedro = out.leads.find((l) => l.prospectId === "c3");
  assert.equal(pedro.siguiente, null);
  const list = out.results[0].contacts;
  assert.deepEqual(list.map((c) => [c.n, c.name]), [[1, "Luis Rivera"], [2, "Pedro Error"]]);
  assert.equal(list[1].prioridad, "baja", "un mensaje por error nunca queda en prioridad alta");
  assert.match(list[1].evidencia, /número equivocado/);
  assert.equal(list[0].siguiente, "Agendar demo");
});

test("A6b · lista clara: enumerada, agrupada por prioridad, sin ids entre corchetes ni nombres repetidos en los puntos", () => {
  const out = toCommandResults({ respuesta: "Encontré 3 contactos para seguimiento [13].", aclaracion: null, acciones: [], recordar: [], preferencias: [], correcciones: [],
    puntos: ["Prioridad alta: Luis Rivera [c1], Ana Soto [c2]", "Recuerda que mañana es feriado."],
    clasificaciones: [
      { prospectId: "c2", clase: "interesado", prioridad: "media", confianza: "media", evidencia: "Pidió información [c2]", siguiente: "Enviarle detalles" },
      { prospectId: "c1", clase: "alta_intencion", prioridad: "alta", confianza: "alta", evidencia: "Pidió precio", siguiente: "Llamarlo hoy" },
      { prospectId: "c1", clase: "alta_intencion", prioridad: "alta", confianza: "alta", evidencia: "duplicado", siguiente: null },
    ] }, snap);
  const r = out.results[0];
  assert.equal(r.title, "Encontré 3 contactos para seguimiento.");
  assert.deepEqual(r.contacts.map((c) => [c.n, c.prospectId, c.prioridad]), [[1, "c1", "alta"], [2, "c2", "media"]]);
  assert.deepEqual(r.lines, ["Recuerda que mañana es feriado."]);
});

test("A7 · no inventa: ids que no existen se descartan; una aclaración se dice en voz", () => {
  const out = toCommandResults({ respuesta: "Hay dos personas que se llaman Luis.", aclaracion: "¿Cuál de los dos?", puntos: [], clasificaciones: [], recordar: [], preferencias: [], correcciones: [],
    acciones: [{ type: "set_stage", prospectId: "inventado", appointmentId: null, stage: "Vendido", text: null, dayOffset: null, time: null }] }, snap);
  assert.equal(out.results.length, 1);
  assert.match(out.results[0].title, /¿Cuál de los dos\?/);
});
