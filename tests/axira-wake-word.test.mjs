import { test } from "node:test";
import assert from "node:assert/strict";
import { detectWake, normalize, loadWakeSetting, saveWakeSetting, retryDelay, WAKE_STORAGE_KEY } from "../app/lib/axira-wake-word.mjs";

test("normalize quita acentos y signos", () => {
  assert.equal(normalize("¡Hey, Axíra!"), "hey axira");
});

test("despierta con las formas comunes de «Hey Axira»", () => {
  for (const s of ["Hey Axira", "hey axira", "Oye Axira", "Ey Aksira", "hey a sira", "Hola Axyra", "hey achira", "OK Axira", "Hey, Axira."]) {
    assert.equal(detectWake(s).woke, true, s);
  }
});

test("«Axira» sola al principio también despierta", () => {
  assert.equal(detectWake("Axira").woke, true);
  assert.equal(detectWake("aksira").woke, true);
});

test("no despierta con conversación normal", () => {
  for (const s of ["", "voy a la oficina", "me duele la axila", "la sira del barco", "hey mercedes", "kira es mi perra", "hasta mañana"]) {
    assert.equal(detectWake(s).woke, false, s);
  }
});

test("devuelve la pregunta dicha de corrido, con acentos", () => {
  assert.deepEqual(detectWake("Hey Axira, ¿a quién llamo primero?"), { woke: true, rest: "a quién llamo primero?" });
  assert.deepEqual(detectWake("oye a sira cómo va el negocio"), { woke: true, rest: "cómo va el negocio" });
  assert.deepEqual(detectWake("hey axira"), { woke: true, rest: "" });
});

test("despierta aunque se diga a mitad de frase", () => {
  assert.equal(detectWake("bueno hey axira dime algo").woke, true);
  assert.equal(detectWake("bueno hey axira dime algo").rest, "dime algo");
});

test("la preferencia del botón se guarda en el equipo", () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  assert.equal(loadWakeSetting(storage), false);
  saveWakeSetting(storage, true);
  assert.equal(store.get(WAKE_STORAGE_KEY), "1");
  assert.equal(loadWakeSetting(storage), true);
  saveWakeSetting(storage, false);
  assert.equal(loadWakeSetting(storage), false);
  assert.equal(loadWakeSetting(undefined), false);
});

test("los reintentos esperan cada vez más, hasta 30 s", () => {
  assert.equal(retryDelay(0), 600);
  assert.equal(retryDelay(1), 1200);
  assert.equal(retryDelay(20), 30000);
});

test("reconoce despedidas cortas, no preguntas", async () => {
  const { isGoodbye } = await import("../app/lib/axira-wake-word.mjs");
  for (const s of ["Gracias", "eso es todo", "Gracias, eso es todo.", "no gracias", "adiós", "ok eso es todo"]) assert.equal(isGoodbye(s), true, s);
  for (const s of ["", "gracias, ahora dime a quién llamo primero hoy por la tarde", "qué es todo esto", "cuántos clientes nuevos"]) assert.equal(isGoodbye(s), false, s);
});
