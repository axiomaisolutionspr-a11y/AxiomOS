// AxiomAI Video Engine — rule-based writer (no AI): script → scenes → spec.
import assert from "node:assert/strict";
import test from "node:test";
import { STORYBOARD_SCHEMA, bulletsOf, headlineOf, planFromScript, specFromStoryboard, storyboardInstructions } from "../app/lib/video-engine/storyboard.mjs";
import { normalizeSpec } from "../app/lib/video-engine/spec.mjs";

const SCRIPT = "¿Tu carro hace ruidos raros cuando frenas? En Taller Ramos te lo resolvemos el mismo día. Hacemos frenos, cambio de aceite, alineación y diagnóstico computarizado. Más de veinte años sirviendo a Bayamón. Este mes, cambio de aceite por solo $39.99. Llámanos al 787-555-0142 y separa tu cita hoy.";

test("plan: hook, features as bullets, offer and call to action in their own scenes", () => {
  const sb = planFromScript(SCRIPT);
  assert.deepEqual(sb.scenes.map(s => s.role), ["hook", "solution", "feature", "offer", "cta"]);
  assert.equal(sb.scenes[1].headline, "Taller Ramos");
  assert.deepEqual(sb.scenes[2].bullets, ["Frenos", "Cambio de aceite", "Alineación", "Diagnóstico computarizado"]);
  assert.equal(sb.scenes[3].headline, "$39.99", "price kept whole (no split at the decimal point)");
  assert.equal(sb.scenes[4].headline, "787-555-0142");
});

test("headlines and bullets helpers", () => {
  assert.equal(headlineOf("¿Tu carro hace ruidos raros cuando frenas?"), "¿Tu carro hace ruidos raros?");
  assert.deepEqual(bulletsOf("Contesta WhatsApp, Messenger e Instagram las 24 horas."), ["WhatsApp", "Messenger", "Instagram"]);
});

test("spec from storyboard is valid and uses the brand colors", () => {
  const spec = normalizeSpec(specFromStoryboard(planFromScript(SCRIPT), { brand: { primary: "#E63946", secondary: "#111111" } }));
  assert.equal(spec.scenes.length, 5);
  assert.ok(spec.scenes.every(s => s.background.type === "gradient" && s.background.colors.includes("#E63946") || s.background.colors.includes("#111111")));
  assert.equal(spec.scenes[4].layers.find(l => l.style === "cta").text, "787-555-0142");
});

test("AI writer contract: strict schema and grounded instructions", () => {
  assert.equal(STORYBOARD_SCHEMA.properties.scenes.items.additionalProperties, false);
  assert.match(storyboardInstructions({ business: "Taller Ramos" }), /No inventes precios/);
});
