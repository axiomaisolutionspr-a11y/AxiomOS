import test from "node:test";
import assert from "node:assert/strict";
import { recordFromConversation, AUTOPILOT_ASSISTANT_ID } from "../app/lib/autopilot-calls.mjs";

const conv = (meta = {}) => ({ id: "conv-12345678", metadata: { assistant_id: AUTOPILOT_ASSISTANT_ID,
  telnyx_agent_target: "+17874548757", telnyx_end_user_target: "+17872320132", ...meta } });
const ins = (status, list) => ({ data: [{ id: "x", status, created_at: "2026-11-30T00:00:00Z", conversation_insights: list }] });
const full = [
  { insight_id: "1419ed0d-a624-4409-9e6f-609d5d2d9de3", result: "Llamar mañana" },
  { insight_id: "ccb54a39-eb06-4f71-9030-d4fc6718eef7", result: "Cliente pidió info." },
  { insight_id: "40a274eb-0363-421d-9661-294fa482a7fe", result: "Resolved" },
  { insight_id: "702ee855-e015-4194-a641-6665d71cec00", result: "New Prospect" },
  { insight_id: "48fa416b-edc9-418d-9ad3-3f2c512d8d9e", result: "Precios" },
  { insight_id: "091cd650-8307-42ec-a2c3-063742c2215c", result: "Not provided" },
  { insight_id: "c4e771e0-8356-4738-80c9-9d051c72a4e4", result: "Rolando" },
  { insight_id: "25353f95-f3ec-4dd1-b26d-3baa56da2293", result: "5" },
];

test("maps insights by id, not by position", () => {
  const r = recordFromConversation(conv(), ins("completed", [...full].reverse()));
  assert.equal(r.ok, true);
  assert.equal(r.record.caller_name, "Rolando");
  assert.equal(r.record.caller_company, null);
  assert.equal(r.record.call_summary, "Cliente pidió info.");
  assert.equal(r.record.caller_phone, "+17872320132");
  assert.equal(r.record.direction, "inbound");
});
test("pending insights are not saved yet", () => {
  assert.deepEqual(recordFromConversation(conv(), ins("in_progress", [])), { ok: false, reason: "pending" });
});
test("other assistants and other lines are ignored", () => {
  assert.equal(recordFromConversation(conv({ assistant_id: "assistant-e31d1efe-369e-4092-a25d-724eeec07e85" }), ins("completed", full)).reason, "assistant");
  assert.equal(recordFromConversation(conv({ telnyx_agent_target: "+17875000289" }), ins("completed", full)).reason, "line");
});

import { cleanCallerName, cleanCompany, cleanNextAction } from "../app/lib/autopilot-calls.mjs";
test("cleans verbose insight answers", () => {
  assert.equal(cleanCallerName("The caller's full name is Rolando. However, since only the first name is provided, and no last name is given, the name i"), "Rolando");
  assert.equal(cleanCallerName("Rolando Oquendo"), "Rolando Oquendo");
  assert.equal(cleanCallerName("Not provided"), null);
  assert.equal(cleanCompany('El nombre de la empresa del usuario es Axiamaí, pero luego menciona "a x e o"'), "Axiamaí");
  assert.equal(cleanCompany("AxiomAI Solutions"), null);
  assert.equal(cleanNextAction("La acción más adecuada después de la llamada es: Human Follow-up. Un representante..."), "Seguimiento por una persona");
  assert.equal(cleanNextAction("Based on the conversation, the most appropriate next action is: No Action Required, or more"), "No requiere acción");
});
