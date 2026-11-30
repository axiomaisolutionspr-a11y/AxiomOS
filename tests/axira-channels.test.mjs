import test from "node:test";
import assert from "node:assert/strict";
import { axiraReplyEnabled, loadChannelStates } from "../app/lib/axira-channels.mjs";

const failing = async () => { throw new Error('relation "axira_channel_settings" does not exist'); };
const rows = (data) => async () => data;

test("sin tabla o sin base, Axira sigue contestando (comportamiento actual)", async () => {
  assert.equal(await axiraReplyEnabled(failing, "whatsapp"), true);
  assert.equal(await axiraReplyEnabled(null, "messenger"), true);
  assert.equal(await axiraReplyEnabled(rows([]), "whatsapp"), true);
});

test("respeta la pausa solo del canal pedido", async () => {
  assert.equal(await axiraReplyEnabled(rows([{ auto_reply: false }]), "whatsapp"), false);
  assert.equal(await axiraReplyEnabled(rows([{ auto_reply: true }]), "messenger"), true);
  assert.equal(await axiraReplyEnabled(rows([{ auto_reply: false }]), "llamadas"), true); // no se controla aquí
});

test("el panel no ofrece interruptores hasta que exista el ajuste", async () => {
  const off = await loadChannelStates(failing);
  assert.equal(off.find((c) => c.id === "whatsapp").switchable, false);
  assert.equal(off.find((c) => c.id === "whatsapp").status, "Activa");
  const on = await loadChannelStates(rows([{ channel: "whatsapp", auto_reply: false, updated: "30/11 11:00 AM" }]));
  const wa = on.find((c) => c.id === "whatsapp");
  assert.equal(wa.switchable, true);
  assert.equal(wa.status, "En pausa");
  assert.equal(on.find((c) => c.id === "instagram").switchable, false);
  assert.equal(on.find((c) => c.id === "linkedin").status, "Próximamente");
});
