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

test("storyboard: every scene is 10 s or less (≤24 words of voice), long sentences split at commas", async () => {
  const { planFromScript, SCENE_MAX_WORDS } = await import("../app/lib/video-engine/storyboard.mjs");
  const long = "En nuestro taller revisamos los frenos, cambiamos el aceite, alineamos las gomas, hacemos diagnóstico computarizado completo y además te damos una inspección gratis de cuarenta puntos para que manejes tranquilo todo el año.";
  const sb = planFromScript(long + " Llámanos al 787-555-0142.");
  for (const sc of sb.scenes) assert.ok(sc.voiceover.split(/\s+/).length <= SCENE_MAX_WORDS, sc.voiceover);
  assert.ok(sb.scenes.length >= 3);
  assert.ok(sb.scenes.some((sc) => /787-555-0142/.test(sc.voiceover)), "phone number kept whole");
});

test("storyboard → spec: options for no on-screen text, captions off and a speaking character", async () => {
  const { planFromScript, specFromStoryboard } = await import("../app/lib/video-engine/storyboard.mjs");
  const sb = planFromScript("¿Tu carro hace ruido? En Taller Ramos lo arreglamos hoy. Llámanos al 787-555-0142.");
  const plain = specFromStoryboard(sb, { textOverlay: false, captions: false, character: "rolando", destination: "reels" });
  assert.equal(plain.captions.enabled, false);
  assert.equal(plain.destination, "reels");
  assert.ok(plain.scenes.every((sc) => sc.layers.every((l) => l.type !== "text")), "no text layers");
  assert.ok(plain.scenes[0].layers.some((l) => l.type === "talking" && l.face === "rolando"));
});
