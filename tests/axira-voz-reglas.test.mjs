import test from "node:test";
import assert from "node:assert/strict";
import { vozReglas } from "../app/lib/axira-voz-reglas.mjs";

test("reglas de voz: español pide 1-2 oraciones, primera persona y una pregunta", () => {
  const r = vozReglas("es");
  assert.match(r, /1 o 2 oraciones/);
  assert.match(r, /primera persona/);
  assert.match(r, /UNA pregunta/);
});

test("reglas de voz: inglés", () => {
  assert.match(vozReglas("en"), /first person/);
});
