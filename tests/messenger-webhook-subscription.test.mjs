import assert from "node:assert/strict";
import test from "node:test";
import { messengerWebhookStatus, subscribeMessengerWebhook } from "../app/lib/messenger-page-token.mjs";

const ENV = { META_PAGE_ID: "1325916230598298", META_APP_ID: "1110045808187610" };
const TOKEN = "EAApage_token_value_abcdefghijklmnop";

const reply = (body, status = 200) => async (url, init) => { reply.calls.push({ url: String(url), init }); return { ok: status < 400, status, json: async () => body }; };
reply.calls = [];

test("subscribed when this app has messages and postbacks", async () => {
  const f = reply({ data: [{ id: "1110045808187610", subscribed_fields: ["messages", "messaging_postbacks", "feed"] }] });
  assert.deepEqual(await messengerWebhookStatus(TOKEN, ENV, f), { subscribed: true, fields: ["messages", "messaging_postbacks", "feed"], missing: [] });
});

test("not subscribed when the app is missing or a field is missing", async () => {
  assert.equal((await messengerWebhookStatus(TOKEN, ENV, reply({ data: [] }))).subscribed, false);
  const partial = await messengerWebhookStatus(TOKEN, ENV, reply({ data: [{ id: "1110045808187610", subscribed_fields: ["feed"] }] }));
  assert.deepEqual(partial.missing, ["messages", "messaging_postbacks"]);
  assert.equal((await messengerWebhookStatus(TOKEN, ENV, reply({ error: { code: 190 } }, 400))).reason, "meta_rejected");
  assert.equal((await messengerWebhookStatus(null, ENV, reply({}))).reason, "not_configured");
});

test("status never includes the token and only reads", async () => {
  reply.calls = [];
  const status = await messengerWebhookStatus(TOKEN, ENV, reply({ data: [] }));
  assert.ok(!JSON.stringify(status).includes(TOKEN));
  assert.equal(reply.calls[0].init.method, undefined);
});

test("subscribe posts the required fields to the configured page", async () => {
  reply.calls = [];
  assert.deepEqual(await subscribeMessengerWebhook(TOKEN, ENV, reply({ success: true })), { ok: true });
  const call = reply.calls[0];
  assert.equal(call.init.method, "POST");
  assert.match(call.url, /\/1325916230598298\/subscribed_apps\?subscribed_fields=messages%2Cmessaging_postbacks$/);
  assert.ok(!call.url.includes(TOKEN));
  assert.equal((await subscribeMessengerWebhook(TOKEN, ENV, reply({ error: { code: 200 } }, 403))).reason, "meta_rejected");
});
