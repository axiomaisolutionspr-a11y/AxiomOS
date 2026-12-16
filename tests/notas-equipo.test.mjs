import test from "node:test";
import assert from "node:assert/strict";
import { notesForAxira } from "../app/lib/axira-asiste/core.mjs";

const notes = [
  "WHATSAPP — MENSAJE RECIBIDO\nNombre de perfil (sin verificar): Leonor\nSolicitud: " + "x".repeat(5000),
  "[WA_REQUEST:abc]",
  "Nota del equipo: Se habló con José Leonor.",
  "Nota de Alex (16 dic 2026, 6:40 p. m.): Quiere la app para vender. ¿Qué plan le conviene?",
].join("\n\n");

test("Axira lee primero las notas del equipo (aunque los registros automáticos sean largos)", () => {
  const out = notesForAxira(notes);
  assert.match(out[0], /^NOTAS DEL EQUIPO/);
  assert.ok(out[0].indexOf("Nota de Alex") < out[0].indexOf("Nota del equipo"), "la más nueva primero");
  assert.match(out[0], /¿Qué plan le conviene\?/);
  assert.match(out[0], /contéstalas/);
  assert.match(out[1], /^Notas automáticas/);
  assert.doesNotMatch(out.join("\n"), /WA_REQUEST/);
});

test("Sin notas", () => {
  assert.deepEqual(notesForAxira(""), ["Notas internas: ninguna"]);
});
