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

import { cleanNextAction } from "../app/lib/insight-clean.mjs";
test("próximo paso corto y en español", () => {
  assert.equal(cleanNextAction("Call Back"), "Devolver la llamada");
  assert.equal(cleanNextAction("Human Follow-up"), "Seguimiento por una persona");
  assert.equal(cleanNextAction("**No Action Required**"), "No requiere acción");
  assert.equal(cleanNextAction("No Action Required. \n\nThe conversation only includes the initial greeting"), "No requiere acción");
  assert.equal(cleanNextAction("Send Information"), "Enviar información");
  assert.equal(cleanNextAction("El próximo paso más adecuado después de la llamada es: **Llamar al prospecto**. \n\nEl usuario..."), "Devolver la llamada");
  assert.equal(cleanNextAction("Intentar nuevo contacto por correo o llamada posterior según disponibilidad de Rolando (Try new contact by email or later call depending on Rolando's availability)"), "Intentar nuevo contacto por correo o llamada posterior según disponibilidad de Rolando");
  assert.equal(cleanNextAction(""), null);
});
test("nombres viejos de Telnyx no se muestran", async () => {
  const { cleanCallerName } = await import("../app/lib/insight-clean.mjs");
  assert.equal(cleanCallerName("not provided in the conversation"), null);
  assert.equal(cleanCallerName("not explicitly provided in the conversation"), null);
  assert.equal(cleanCallerName("Rolando Oquendo"), "Rolando Oquendo");
});
