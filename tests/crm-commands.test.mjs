import test from "node:test";
import assert from "node:assert/strict";
import { interpretCommand, parseDays, parseTime, splitCommands, minutesToTime, timeToMinutes } from "../app/lib/crm-commands.js";

// Viernes 4 de diciembre de 2026, 2:40 p. m.
const prospects = [
  ["v1", "María Santiago (demo)", "nuevo", "tibio"], ["v2", "Luis Rodríguez (demo)", "interesado", "listo"],
  ["v3", "Carmen Ortiz (demo)", "seguimiento", "tibio"], ["v4", "José Vega (demo)", "cliente", null],
  ["v5", "Ana Colón (demo)", "interesado", "tibio", false], ["v7", "Wanda Rivera (demo)", "nuevo", "curioso"],
  ["v8", "Kevin Díaz (demo)", "nuevo", "listo"], ["v9", "María López (demo)", "nuevo", "curioso"],
].map(([id, name, stage, tier, consent]) => ({ id, name, stage, tier, consent }));
const appointments = [
  { id: "a1", prospectId: "v1", dayOffset: 2, time: "10:00 AM", kind: "demo", confirmed: false },
  { id: "a2", prospectId: "v4", dayOffset: 1, time: "3:00 PM", kind: "filtro", confirmed: true },
  { id: "a3", prospectId: "v2", dayOffset: 3, time: "5:30 PM", kind: "demo", confirmed: false },
  { id: "a5", prospectId: "v8", dayOffset: 1, time: "10:00 AM", kind: "demo", confirmed: false },
];
const ctx = { lang: "es", todayDow: 5, nowMinutes: 14 * 60 + 40, prospects, appointments,
  threads: [{ prospectId: "v7", lastFrom: "client", lastText: "cuánto cuesta?", unread: 1, hoursSinceClient: 26 }, { prospectId: "v2", lastFrom: "axira", unread: 0 }],
  followups: [{ id: "f1", prospectId: "v3", dueInHours: -3, task: "Llamar", done: false }] };
const run = (q) => interpretCommand(q, ctx);
const steps = (q) => run(q).filter((r) => r.kind === "plan").flatMap((r) => r.steps.map((s) => s.action));

test("días y horas", () => {
  assert.deepEqual(parseDays("pasa las citas de manana al jueves", 5), [1, 6]);
  assert.deepEqual(parseDays("manana en la manana", 5), [1]);
  assert.deepEqual(parseDays("el viernes", 5), [7]);
  assert.equal(parseTime("a las 3"), 15 * 60);
  assert.equal(parseTime("a las 10:30"), 10 * 60 + 30);
  assert.equal(parseTime("a las 8 de la noche"), 20 * 60);
  assert.equal(minutesToTime(timeToMinutes("3:00 PM")), "3:00 PM");
});

test("parte varias órdenes sin cortar nombres", () => {
  assert.deepEqual(splitCommands("resume los interesados y pasa las citas de mañana al jueves"), ["resume los interesados", "pasa las citas de mañana al jueves"]);
  assert.deepEqual(splitCommands("¿quién me escribió y no le he contestado?"), ["¿quién me escribió y no le he contestado?"]);
});

test("el ejemplo del anuncio: resume y reprograma en una frase", () => {
  const r = run("Resume los interesados de esta semana y reprograma las citas de mañana para el jueves");
  assert.equal(r[0].kind, "answer");
  const moves = r[1].steps.map((s) => s.action);
  assert.deepEqual(moves.map((m) => [m.id, m.toDayOffset, m.toTime]), [["a2", 6, "3:00 PM"], ["a5", 6, "10:00 AM"]]);
});

test("sin contestar", () => {
  const [r] = run("¿Quién me escribió y no le he contestado?");
  assert.equal(r.kind, "answer");
  assert.match(r.lines[0], /Wanda/);
});

test("etiqueta y recordatorio con pronombre", () => {
  const a = steps("Marca a Wanda como tibia y recuérdame llamarla mañana a las 10");
  assert.deepEqual(a[0], { type: "set_tier", prospectId: "v7", tier: "tibio" });
  assert.equal(a[1].type, "create_followup");
  assert.equal(a[1].prospectId, "v7");
  assert.equal(a[1].dueInHours, Math.round((24 * 60 + 600 - (14 * 60 + 40)) / 60));
});

test("mover una cita, agendar, cancelar y cambiar etapa", () => {
  assert.deepEqual(steps("Mueve la cita de Luis al lunes a las 2")[0], { type: "move_appointment", id: "a3", prospectId: "v2", toDayOffset: 3, toTime: "2:00 PM", from: "el lunes 5:30 PM" });
  assert.deepEqual(steps("Agéndale una instalación a Kevin el martes a las 11")[0], { type: "create_appointment", prospectId: "v8", dayOffset: 4, time: "11:00 AM", kind: "instalacion" });
  assert.equal(steps("cancela la cita de José")[0].type, "cancel_appointment");
  assert.deepEqual(steps("pasa a Luis a cliente")[0], { type: "set_stage", prospectId: "v2", stage: "cliente" });
});

test("lo que le escribe al cliente queda marcado", () => {
  const plan = run("escríbele a Ana que llego a las 3").find((r) => r.kind === "plan");
  assert.equal(plan.steps[0].contactsClient, true);
  assert.match(plan.warnings[0], /promociones/);
  assert.equal(run("confirma las citas de mañana")[0].steps[0].contactsClient, true);
});

test("no adivina cuando hay dos personas con el mismo nombre", () => {
  const [r] = run("pasa a María a cliente");
  assert.equal(r.kind, "unknown");
  assert.match(r.title, /apellido/);
  assert.equal(steps("pasa a María López a cliente")[0].prospectId, "v9");
});

test("consultas de agenda y orden desconocida", () => {
  const [r] = run("qué tengo mañana");
  assert.equal(r.kind, "answer");
  assert.equal(r.lines.length, 2);
  assert.equal(run("hola")[0].kind, "unknown");
});

test("inglés básico", () => {
  const a = interpretCommand("move tomorrow's appointments to Thursday", { ...ctx, lang: "en" });
  assert.equal(a[0].kind, "plan");
  assert.equal(a[0].steps.length, 2);
});

test("CRM con sus propias etapas y citas que no avisan solas", () => {
  const real = { lang: "es", todayDow: 5, nowMinutes: 600,
    prospects: [{ id: "1", name: "Pedro Ortiz", stage: "Interesado" }, { id: "2", name: "Lucía Marrero", stage: "Cita agendada" }],
    appointments: [{ id: "9", prospectId: "2", dayOffset: 3, time: "10:00 AM", kind: "Demo", confirmed: false }],
    stageWords: { "Cotización enviada": ["cotizacion enviada", "cotizacion"], "Vendido": ["vendido", "cliente"], "Interesado": ["interesado"] },
    stageNames: { "Cotización enviada": "Cotización enviada" }, openStages: ["Interesado", "Cita agendada"], notifyOnMove: false, confirmSendsMessage: false };
  const a = interpretCommand("pasa a Pedro a cotización", real)[0];
  assert.deepEqual(a.steps[0].action, { type: "set_stage", prospectId: "1", stage: "Cotización enviada" });
  const m = interpretCommand("mueve la cita de Lucía al martes a las 11", real)[0];
  assert.equal(m.steps[0].action.toTime, "11:00 AM");
  assert.match(m.warnings.at(-1), /desde aquí no se le envía nada/);
  const c = interpretCommand("confirma la cita de Lucía", real)[0];
  assert.equal(c.steps[0].contactsClient, false);
  assert.match(interpretCommand("resume los interesados", real)[0].title, /2 prospectos abiertos/);
});

import { parseReply, speakable } from "../app/lib/crm-commands.js";
test("respuestas por voz y texto para leer", () => {
  assert.equal(parseReply("Sí, hazlo"), "yes");
  assert.equal(parseReply("dale"), "yes");
  assert.equal(parseReply("No, espera"), "no");
  assert.equal(parseReply("adiós Axira"), "end");
  assert.equal(parseReply("mueve la cita de Luis"), null);
  assert.equal(speakable("Mover la cita de Luis (demo) a las 3:00 PM ✓"), "Mover la cita de Luis a las 3 de la tarde");
});
