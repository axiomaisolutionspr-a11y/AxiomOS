import test from "node:test";
import assert from "node:assert/strict";
import { cleanCallerName, cleanCompany } from "../app/lib/insight-clean.mjs";

test("nombre: extrae el dato corto de oraciones en inglés o español", () => {
  assert.equal(cleanCallerName("The caller's full name is Rolando. However, since only the first name is provided, the name i"), "Rolando");
  assert.equal(cleanCallerName("The caller's name is Loraine Rivera."), "Loraine Rivera");
  assert.equal(cleanCallerName("El nombre completo del usuario es Ana Ruiz."), "Ana Ruiz");
  assert.equal(cleanCallerName("Rolando Oquendo"), "Rolando Oquendo");
});

test("nombre: si no hay dato claro devuelve null (la base conserva el anterior)", () => {
  assert.equal(cleanCallerName("Not provided"), null);
  assert.equal(cleanCallerName("The caller did not provide their name during the conversation, so it cannot be determined."), null);
  assert.equal(cleanCallerName(""), null);
  assert.equal(cleanCallerName(undefined), null);
});

test("negocio: dato corto, nunca párrafos ni AxiomAI", () => {
  assert.equal(cleanCompany('The company or business name is "Optical Ilusion".'), "Optical Ilusion");
  assert.equal(cleanCompany("Taller Ruiz"), "Taller Ruiz");
  assert.equal(cleanCompany('El nombre de la empresa del usuario es Barbería Lolo, pero luego menciona "a x e o"'), "Barbería Lolo");
  assert.equal(cleanCompany('AxiomaI Solutions (note: the conversation starts with the assistant mentioning "AxiomAI Solutions", but the user corrects it)'), null);
  assert.equal(cleanCompany("AxiomAI Solutions"), null);
  assert.equal(cleanCompany("Not provided"), null);
  assert.equal(cleanCompany("The caller did not mention a specific company or business name."), null);
});

test("ningún resultado es un párrafo", () => {
  const long = "The caller mentions several things about the business. It is unclear which one is the real company, however it might be X.";
  assert.equal(cleanCompany(long), null);
  assert.equal(cleanCallerName(long), null);
});
