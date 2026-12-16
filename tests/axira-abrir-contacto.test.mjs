import test from "node:test";
import assert from "node:assert/strict";
import { toCommandResults, COMMAND_SCHEMA, commandInstructions } from "../app/lib/axira-command-ai.mjs";

const snap = { prospects: [{ id: "41", name: "Leonor", stage: "Nuevo" }, { id: "9", name: "Alex Feliciano", stage: "Cita agendada" }], appointments: [], memory: [] };
const base = { respuesta: "Te abro la conversación de Leonor.", puntos: [], clasificaciones: [], acciones: [], recordar: [], preferencias: [], correcciones: [], aclaracion: null, llamar: null, objetivoLlamada: null };

test("«Llévame a la llamada de hoy»: la respuesta trae el contacto que hay que abrir", () => {
  const r = toCommandResults({ ...base, abrir: "41" }, snap);
  assert.equal(r.results[0].kind, "answer");
  assert.equal(r.results[0].open, "41");
});

test("Un id que no existe en el CRM no se abre", () => {
  const r = toCommandResults({ ...base, abrir: "999" }, snap);
  assert.equal(r.results[0].open, undefined);
  assert.equal(toCommandResults({ ...base, abrir: null }, snap).results[0].open, undefined);
});

test("El esquema exige 'abrir' y las instrucciones dicen que sí puede abrir y que cuente las llamadas pautadas", () => {
  assert.ok(COMMAND_SCHEMA.required.includes("abrir"));
  assert.ok(COMMAND_SCHEMA.properties.abrir);
  const ins = commandInstructions();
  assert.match(ins, /tú SÍ puedes abrir en pantalla/);
  assert.match(ins, /LLAMADAS PAUTADAS/);
});

test("«Llama a Leonor y averigua qué quiere»: deja lista la llamada de Axira con su objetivo", () => {
  const r = toCommandResults({ ...base, abrir: "41", llamar: "axira", objetivoLlamada: "Aclarar si quiere vender sus propiedades o su aplicación" }, snap);
  assert.deepEqual(r.results[0].call, { mode: "axira", goal: "Aclarar si quiere vender sus propiedades o su aplicación" });
  assert.equal(r.results[0].open, "41");
});

test("Sin contacto válido no se prepara ninguna llamada", () => {
  assert.equal(toCommandResults({ ...base, abrir: "999", llamar: "axira", objetivoLlamada: "x" }, snap).results[0].call, undefined);
  assert.equal(toCommandResults({ ...base, abrir: "41", llamar: null, objetivoLlamada: null }, snap).results[0].call, undefined);
  assert.ok(COMMAND_SCHEMA.required.includes("llamar"));
  assert.match(commandInstructions(), /La llamada nunca empieza sola/);
});

test("«Llámala, yo hablo» prepara la llamada desde la empresa (habla el dueño)", () => {
  assert.deepEqual(toCommandResults({ ...base, abrir: "41", llamar: "empresa", objetivoLlamada: null }, snap).results[0].call, { mode: "empresa", goal: "" });
  assert.match(commandInstructions(), /yo hablo/);
});
