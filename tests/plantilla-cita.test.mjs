import test from "node:test";
import assert from "node:assert/strict";
import { APPOINTMENT_TEMPLATE, appointmentLabels, appointmentParams, renderAppointmentTemplate } from "../app/lib/crm-outreach.mjs";

test("Plantilla de confirmación de cita: UTILITY, 4 variables, sin variable al principio ni al final", () => {
  assert.equal(APPOINTMENT_TEMPLATE.category, "UTILITY");
  assert.equal((APPOINTMENT_TEMPLATE.body.match(/\{\{\d\}\}/g) || []).length, 4);
  assert.equal(APPOINTMENT_TEMPLATE.example.length, 4);
  assert.doesNotMatch(APPOINTMENT_TEMPLATE.body, /^\{\{|\}\}[.\s]*$/);
});

test("José Leonor: la cita del miércoles 16-dic a la 1:00 p. m.", () => {
  assert.deepEqual(appointmentLabels("2026-12-16T17:00:00Z"), { fecha: "miércoles 16 de diciembre", hora: "1:00 p. m." });
  assert.equal(renderAppointmentTemplate("José Leonor", "miércoles 16 de diciembre", "1:00 p. m.", "Ave. Andalucía 401, Puerto Nuevo"),
    "Hola José, le confirmamos su cita con AxiomAI Solutions. Fecha: miércoles 16 de diciembre. Hora: 1:00 p. m. (hora de Puerto Rico). Lugar: Ave. Andalucía 401, Puerto Nuevo. Si necesita cambiarla, puede responder a este mensaje.");
});

test("Los datos de la cita se limpian y se exigen", () => {
  assert.equal(appointmentParams("", "1:00 p. m.", "x").ok, false);
  assert.deepEqual(appointmentParams(" lunes\n21 ", "2:00 p. m.", "Zoom {x}").values, ["lunes 21", "2:00 p. m.", "Zoom x"]);
  assert.equal(appointmentParams("x".repeat(61), "1", "y").ok, false);
});
