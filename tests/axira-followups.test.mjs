import test from "node:test";
import assert from "node:assert/strict";
import {
  isOptOutText, isBusinessHour, recipientFromIdentity, followUpDecision,
  axiraFollowUpEnabled, runFollowUps, FOLLOW_UP_MESSAGE, MAX_PER_RUN,
} from "../app/lib/axira-followups.mjs";
import { loadChannelStates } from "../app/lib/axira-channels.mjs";

// Base simulada: responde según el texto de la consulta.
function fakeDb({ enabled = true, candidates = [], prospects = {}, optOuts = [], claimTaken = new Set() } = {}) {
  const log = { inserts: [], updates: [], messages: [] };
  const sql = async (strings, ...values) => {
    const q = strings.join("?");
    if (q.includes("to_jsonb(s)->>'follow_up'") && q.includes("WHERE channel")) return enabled === null ? [] : [{ follow_up: String(enabled) }];
    if (q.includes("WITH conv AS")) return candidates;
    if (q.includes("FROM prospects")) { const k = values[0]; return prospects[k] ? [{ crm_stage: prospects[k] }] : []; }
    if (q.includes("whatsapp_manual_opt_outs")) return optOuts.includes(values[0]) ? [{ "?column?": 1 }] : [];
    if (q.includes("INSERT INTO axira_followups")) {
      const key = values[1];
      if (claimTaken.has(key)) return [];
      claimTaken.add(key); log.inserts.push(key); return [{ id: log.inserts.length }];
    }
    if (q.includes("UPDATE axira_followups")) { log.updates.push(q.includes("'sent'") ? "sent" : "failed"); return []; }
    if (q.includes("INSERT INTO whatsapp_messages")) { log.messages.push(values); return []; }
    throw new Error("consulta inesperada: " + q);
  };
  return { sql, log };
}

const conv = (key, identity, text = "¿Cuánto cuesta?") => ({
  conversation_key: key, identity, last_user_text: text,
  last_user_at: new Date("2026-11-30T13:00:00Z"), last_axira_at: new Date("2026-11-30T13:01:00Z"),
});
const DAY = new Date("2026-11-30T18:00:00Z"); // 2:00 p.m. en Puerto Rico
const NIGHT = new Date("2026-12-01T03:00:00Z"); // 11:00 p.m. en Puerto Rico

test("detecta cuando el cliente no quiere más mensajes", () => {
  for (const t of ["No me interesa", "no gracias", "BAJA", "Stop", "por favor no me escriban más", "quiero darme de baja", "Ya no me interesa"])
    assert.equal(isOptOutText(t), true, t);
  for (const t of ["¿Cuánto cuesta?", "Gracias, lo pienso", "Me interesa el plan", "no sé todavía"])
    assert.equal(isOptOutText(t), false, t);
});

test("horario de Puerto Rico: 8 a.m. a 8 p.m.", () => {
  assert.equal(isBusinessHour(DAY), true);
  assert.equal(isBusinessHour(NIGHT), false);
  assert.equal(isBusinessHour(new Date("2026-11-30T11:59:00Z")), false); // 7:59 a.m.
  assert.equal(isBusinessHour(new Date("2026-11-30T12:00:00Z")), true); // 8:00 a.m.
});

test("destinatario por teléfono o BSUID", () => {
  assert.deepEqual(recipientFromIdentity("17875551234"), { kind: "phone", value: "17875551234" });
  assert.deepEqual(recipientFromIdentity("bsuid:US.abc"), { kind: "bsuid", value: "US.abc" });
  assert.equal(recipientFromIdentity(""), null);
  assert.equal(recipientFromIdentity("123"), null);
});

test("no le escribe a Perdido, bajas manuales ni a quien dijo que no", () => {
  assert.equal(followUpDecision(conv("a", "17875551234")).send, true);
  assert.equal(followUpDecision(conv("a", "17875551234"), { stage: "Perdido" }).reason, "prospecto_perdido");
  assert.equal(followUpDecision(conv("a", "17875551234"), { optedOut: true }).reason, "baja_manual");
  assert.equal(followUpDecision(conv("a", "17875551234", "no me interesa")).reason, "cliente_no_quiere");
  assert.equal(followUpDecision(conv("a", "17875551234", "#reset")).reason, "reinicio");
});

test("caso Sonia: 'No interés', 'scam' y un 'gracias' al final", () => {
  for (const t of ["No interes  en su servicio", "No interés", "No estoy interesada", "Esto es un scam", "Es una estafa", "No compro nada.   Gracias", "No he conversation con du compañía."])
    assert.equal(isOptOutText(t), true, t);
  for (const t of ["Me interesa", "¿Qué interés cobran?", "Es muy interesante", "No necesito cita, solo precios"])
    assert.equal(isOptOutText(t), false, t);
  const c = { ...conv("s", "17867610122", "Gracias a usted"), user_texts: ["Gracias a usted", "Esto es un scam", "No interes en su servicio"] };
  assert.equal(followUpDecision(c).reason, "cliente_no_quiere");
  assert.equal(followUpDecision({ ...conv("t", "17875551234", "Gracias"), user_texts: ["Gracias", "¿Cuánto cuesta?"] }).send, true);
});

test("apagado por defecto: sin ajuste o con error, no envía", async () => {
  assert.equal(await axiraFollowUpEnabled(null), false);
  assert.equal(await axiraFollowUpEnabled(async () => { throw new Error("no column"); }), false);
  assert.equal(await axiraFollowUpEnabled(fakeDb({ enabled: null }).sql), false);
  assert.equal(await axiraFollowUpEnabled(fakeDb({ enabled: false }).sql), false);
  assert.equal(await axiraFollowUpEnabled(fakeDb({ enabled: true }).sql), true);
});

test("envía una vez, guarda en el historial y respeta las exclusiones", async () => {
  const { sql, log } = fakeDb({
    candidates: [conv("whatsapp:17875550001", "17875550001"), conv("whatsapp:17875550002", "17875550002"), conv("whatsapp:17875550003", "17875550003")],
    prospects: { "phone:7875550002": "Perdido" },
    optOuts: ["7875550003"],
  });
  const sent = [];
  const r = await runFollowUps({ sql, now: DAY, send: async (to, text) => { sent.push([to, text]); } });
  assert.equal(r.sent, 1);
  assert.deepEqual(sent, [[{ kind: "phone", value: "17875550001" }, FOLLOW_UP_MESSAGE]]);
  assert.deepEqual(log.updates, ["sent"]);
  assert.equal(log.messages.length, 1);
  assert.deepEqual(r.skipped.sort(), ["baja_manual", "prospecto_perdido"]);
});

test("no envía de noche, apagado, ni lo ya reservado por otra ronda", async () => {
  const send = async () => { throw new Error("no debía enviar"); };
  assert.equal((await runFollowUps({ sql: fakeDb({ candidates: [conv("k", "17875550001")] }).sql, now: NIGHT, send })).sent, 0);
  assert.equal((await runFollowUps({ sql: fakeDb({ enabled: false, candidates: [conv("k", "17875550001")] }).sql, now: DAY, send })).sent, 0);
  const taken = fakeDb({ candidates: [conv("k", "17875550001")], claimTaken: new Set(["k"]) });
  const r = await runFollowUps({ sql: taken.sql, now: DAY, send });
  assert.deepEqual(r.skipped, ["ya_reservado"]);
});

test("simulación (Preview) nunca envía ni guarda", async () => {
  const { sql, log } = fakeDb({ enabled: false, candidates: [conv("k", "17875550001")] });
  const r = await runFollowUps({ sql, now: NIGHT, dryRun: true, send: async () => { throw new Error("no"); } });
  assert.deepEqual(r.skipped, ["simulacion"]);
  assert.equal(log.inserts.length, 0);
});

test("si el envío falla, se marca fallido y no se repite", async () => {
  const { sql, log } = fakeDb({ candidates: [conv("k", "17875550001")] });
  const r = await runFollowUps({ sql, now: DAY, send: async () => { throw new Error("Meta #131047"); } });
  assert.equal(r.failed, 1);
  assert.deepEqual(log.updates, ["failed"]);
  assert.equal(log.messages.length, 0);
});

test("límite por ronda", async () => {
  const many = Array.from({ length: 25 }, (_, i) => conv(`k${i}`, `1787555${String(i).padStart(4, "0")}`));
  const r = await runFollowUps({ sql: fakeDb({ candidates: many }).sql, now: DAY, send: async () => {} });
  assert.equal(r.sent, MAX_PER_RUN);
});

test("panel: el interruptor de seguimiento aparece solo con la bitácora creada", async () => {
  const base = async (strings) => {
    const q = strings.join("?");
    if (q.includes("FROM axira_channel_settings s")) return [{ channel: "whatsapp", auto_reply: true, follow_up: "true", updated: null }];
    if (q.includes("to_regclass")) return [{ ok: true }];
    return [];
  };
  const wa = (await loadChannelStates(base)).find((c) => c.id === "whatsapp");
  assert.equal(wa.followUpSwitchable, true);
  assert.equal(wa.followUp, "Activo");
  const noLog = async (strings) => (strings.join("?").includes("to_regclass") ? [{ ok: false }] : []);
  const wa2 = (await loadChannelStates(noLog)).find((c) => c.id === "whatsapp");
  assert.equal(wa2.followUpSwitchable, false);
  assert.equal(wa2.followUp, "Próximamente");
  assert.equal(wa2.switchable, true); // el interruptor de contestar no se afecta
});
