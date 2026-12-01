import assert from "node:assert/strict";
import test from "node:test";
import { messengerProfileName } from "../app/lib/messenger-profile.mjs";

const res = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });

test("joins first and last name", async () => {
  assert.equal(await messengerProfileName("28776405278666559", "tok", {}, res({ first_name: "Rolando", last_name: "Oquendo" })), "Rolando Oquendo");
  assert.equal(await messengerProfileName("28776405278666559", "tok", {}, res({ name: "Myriam Pimentel" })), "Myriam Pimentel");
});

test("returns null on errors, bad ids or missing token", async () => {
  assert.equal(await messengerProfileName("28776405278666559", "tok", {}, res({ error: { code: 100 } }, 400)), null);
  assert.equal(await messengerProfileName("abc/../me", "tok", {}, res({ name: "x" })), null);
  assert.equal(await messengerProfileName("28776405278666559", null, {}, res({ name: "x" })), null);
  assert.equal(await messengerProfileName("28776405278666559", "tok", {}, async () => { throw new Error("net"); }), null);
});

test("strips control characters and caps length", async () => {
  const name = await messengerProfileName("28776405278666559", "tok", {}, res({ first_name: "A\u0007na", last_name: "x".repeat(200) }));
  assert.ok(!/[\u0000-\u001f]/.test(name));
  assert.ok(name.length <= 80);
});
