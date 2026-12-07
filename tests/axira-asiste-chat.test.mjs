import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chatKey, loadChat, saveChat, clearChat, demoAdvice, MAX_TURNS } from "../app/lib/axira-asiste/chat-memory.mjs";

function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const turn = q => ({ question: q, advice: { resumen: q, prioridad: "media" }, refs: {}, consultationId: q, cached: false, injection: false });

test("una conversación por cliente y una general", () => {
  assert.equal(chatKey({ scope: "cliente", contact: { id: "abc" } }), "c:abc");
  assert.equal(chatKey({ scope: "general", tab: "centro" }), "g");
  assert.equal(chatKey({ scope: "general", tab: "preguntar" }), "g");
  assert.equal(chatKey(null), "");
});

test("la conversación se guarda, se recupera en orden y se limita", () => {
  const s = memoryStorage();
  saveChat(s, "c:1", [turn("a"), turn("b")]);
  assert.deepEqual(loadChat(s, "c:1").map(t => t.question), ["a", "b"]);
  assert.deepEqual(loadChat(s, "c:2"), []);
  saveChat(s, "g", Array.from({ length: MAX_TURNS + 5 }, (_, i) => turn(String(i))));
  const g = loadChat(s, "g");
  assert.equal(g.length, MAX_TURNS); assert.equal(g.at(-1).question, String(MAX_TURNS + 4));
  clearChat(s, "c:1"); assert.deepEqual(loadChat(s, "c:1"), []);
});

test("datos dañados o sin almacenamiento no rompen el panel", () => {
  const s = memoryStorage(); s.setItem("axira-asiste-chat:g", "{no es json"); assert.deepEqual(loadChat(s, "g"), []);
  s.setItem("axira-asiste-chat:g", JSON.stringify([{ question: 1 }, turn("ok")])); assert.deepEqual(loadChat(s, "g").map(t => t.question), ["ok"]);
  assert.deepEqual(loadChat(null, "g"), []);
  saveChat({ setItem() { throw new Error("lleno"); } }, "g", [turn("x")]);
});

test("respuesta del demo tiene la forma de una respuesta real y no inventa borradores", () => {
  const a = demoAdvice("¿Qué le contesto?", "Ana");
  for (const k of ["resumen", "hechos", "interpretaciones", "recomendaciones", "borradores", "prioridad", "no_verificable", "alertas"]) assert.ok(k in a, k);
  assert.equal(a.borradores.length, 0);
});

test("el panel no bloquea el CRM: sin fondo oscuro modal, se puede minimizar y conserva la conversación", () => {
  const src = readFileSync(new URL("../app/prospectos/simple/AxiraAsiste.tsx", import.meta.url), "utf8");
  assert.ok(!src.includes('aria-modal="true"'));
  assert.ok(!src.includes("asiste-backdrop"));
  assert.ok(src.includes("Minimizar"));
  assert.ok(src.includes("saveChat(") && src.includes("loadChat("));
});
