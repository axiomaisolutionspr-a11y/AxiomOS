// AxiomAI Video Engine — production plan (idea → brief, bible, scenes, prompts, GPU shots, render spec).
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { validatePlan, shotPrompt, gpuShots, planToSpec, planDocs, minSeconds } from "../app/lib/video-engine/production.mjs";
import { normalizeSpec } from "../app/lib/video-engine/spec.mjs";

const PLAN = JSON.parse(fs.readFileSync(new URL("../docs/video-engine/ejemplos/axira-llamadas-reels.plan.json", import.meta.url)));
const clone = () => structuredClone(PLAN);

test("the example plan is valid and its only warning is the provisional voice", () => {
  const v = validatePlan(PLAN);
  assert.equal(v.ok, true, v.errors.join(" | "));
  assert.equal(v.totalSeconds, 33);
  assert.deepEqual(v.warnings.map((w) => w.split(":")[0]), ["Personaje axira"]);
});

test("continuity errors are caught", () => {
  const p = clone();
  p.scenes[2].characters = ["axira", "fantasma"];                       // not in the bible
  p.scenes[1].location = "playa";                                       // not in the bible
  p.scenes[3].wardrobe_change = undefined;
  p.scenes[5].wardrobe_change = { axira: "vestido rojo" };              // change without a reason
  p.scenes[5].characters = ["axira"];
  const e = validatePlan(p).errors.join(" | ");
  assert.match(e, /fantasma/); assert.match(e, /playa/); assert.match(e, /cambia de ropa sin/);
});

test("a cloned voice needs recorded consent; an avatar shot needs dialogue; the logo is never altered", () => {
  const p = clone();
  p.bible.characters[0].voice = { source: "clonada" };
  p.scenes[2].dialogue = [];
  p.bible.brand.alter_logo = true;
  const e = validatePlan(p).errors.join(" | ");
  assert.match(e, /consentimiento/); assert.match(e, /necesita diálogo/); assert.match(e, /no se altera/);
});

test("timing: too many words for the seconds is a warning, with the seconds it needs", () => {
  const p = clone();
  p.scenes[2].seconds = 4;
  assert.ok(minSeconds(p.scenes[2]) > 8);
  assert.match(validatePlan(p).warnings.join(" "), /a ritmo natural necesita ≈ 8\.\d s/);
});

test("shot prompts reuse the bible's exact words for the same person, clothes and place", () => {
  const s3 = shotPrompt(PLAN, PLAN.scenes[2]), s6 = shotPrompt(PLAN, PLAN.scenes[5]);
  for (const words of [PLAN.bible.characters[0].look_en, PLAN.bible.characters[0].wardrobe_en, PLAN.bible.locations[0].prompt_en]) {
    assert.ok(s3.includes(words) && s6.includes(words), words);
  }
  assert.match(s3, /lips close on p b m/);                                // avatar shots carry the speech direction
  assert.doesNotMatch(shotPrompt(PLAN, PLAN.scenes[0]), /lips close/);    // b-roll does not
});

test("GPU shots: avatar shots name the speaker and reference; graphics never go to the GPU", () => {
  const g = gpuShots(PLAN);
  assert.deepEqual(g.map((x) => `${x.scene}:${x.kind}`), ["s1:broll", "s2:broll", "s3:avatar", "s5:broll", "s6:avatar"]);
  assert.equal(g.find((x) => x.scene === "s3").voice.who, "axira");
  assert.equal(g.find((x) => x.scene === "s3").reference_image, PLAN.bible.characters[0].reference_image);
});

test("draft spec: avatar scenes use the approved reference photo, rendered shots replace the draft, the result is a valid spec", () => {
  const draft = normalizeSpec(planToSpec(PLAN, { locations: { salon: "/tmp/salon.png" }, refs: { axira: "/tmp/axira.jpg" } }));
  assert.equal(draft.scenes[2].background.src, "/tmp/axira.jpg");
  assert.equal(draft.scenes[2].layers.some((l) => l.type === "talking"), false);   // no older avatar in the draft
  assert.equal(draft.scenes[0].background.src, "/tmp/salon.png");
  assert.equal(draft.scenes[3].background.type, "gradient");                        // graphics scene
  const final = normalizeSpec(planToSpec(PLAN, { shots: { s3: "/tmp/s3.mp4" }, voices: { s3: "/tmp/s3.wav" } }));
  assert.deepEqual(final.scenes[2].background, { kenburns: false, type: "video", src: "/tmp/s3.mp4" });
  assert.equal(final.scenes[2].voiceFile, "/tmp/s3.wav");
  assert.match(final.scenes[2].voiceover, /^Hola, soy Axira/);
});

test("review documents cover brief, script, scenes and continuity", () => {
  const d = planDocs(PLAN);
  assert.deepEqual(Object.keys(d), ["01_brief.md", "02_guion.md", "03_escenas.md", "04_continuidad.md"]);
  assert.match(d["01_brief.md"], /## Supuestos/);
  assert.match(d["02_guion.md"], /\*\*Axira\*\* \(cálida, segura\): Hola, soy Axira/);
  assert.match(d["03_escenas.md"], /\| 3 \| 9 \| Salón de belleza \| axira \| plano medio \| estática \| avatar \|/);
  assert.match(d["04_continuidad.md"], /blusa azul marino/);
});

test("plan seconds are what the viewer sees: crossfades are added back so the total matches the plan", () => {
  const spec = planToSpec(PLAN, {});
  const sum = spec.scenes.reduce((t, s) => t + s.duration, 0);
  const fades = spec.scenes.filter((s, i) => i && s.transition !== "none").length;
  assert.equal(+(sum - fades * 0.5).toFixed(2), 33);
});

test("a provisional location still always drifts (never a frozen frame), even with a static camera", () => {
  const spec = normalizeSpec(planToSpec(PLAN, { locations: { salon: "/tmp/salon.png" }, provisional: ["salon"] }));
  assert.equal(spec.scenes[4].background.kenburns, true);   // s5: "estática" on a provisional card
  const real = normalizeSpec(planToSpec(PLAN, { locations: { salon: "/tmp/salon.png" } }));
  assert.equal(real.scenes[4].background.kenburns, false);  // a real photo keeps the locked-off camera
});
