import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSpec } from "../app/lib/video-engine/spec.mjs";
import { checkQuality } from "../app/lib/video-engine/quality.mjs";

const good = {
  destination: "tiktok-ad",
  scenes: [
    { voiceover: "¿Tu carro hace ruidos raros?", layers: [{ type: "text", style: "title", text: "¿Ruidos raros?", start: 0.1 }] },
    { voiceover: "En Taller Ramos lo revisamos el mismo día, con diagnóstico computarizado y garantía.", layers: [{ type: "text", style: "bullets", items: ["Frenos", "Aceite", "Diagnóstico"] }] },
    { voiceover: "Veinte años sirviendo a Bayamón con mecánicos certificados y precios justos para tu familia.", layers: [{ type: "text", style: "title", text: "20 años" }] },
    { voiceover: "Llámanos hoy al 787-555-0142 y separa tu cita.", layers: [{ type: "text", style: "cta", text: "787-555-0142" }] },
  ],
};

test("quality: destination sets the format; a clean ad has no errors", () => {
  const s = normalizeSpec(good);
  assert.equal(s.format, "9:16");
  const q = checkQuality(s);
  assert.equal(q.issues.filter((x) => x.level === "error").length, 0, JSON.stringify(q.issues));
  assert.ok(q.score >= 80, `score ${q.score}`);
});

test("quality: flags long scenes, late hook, crowded text and missing seal", () => {
  const bad = structuredClone(good);
  bad.brand = { poweredBy: false };
  bad.scenes[0].layers[0].start = 2.5;
  bad.scenes[0].voiceover = "Hola a todos y bienvenidos a este video donde les vamos a contar muchas cosas importantes sobre nuestro taller, sus servicios, sus precios, sus horarios y todo lo que hacemos por ti cada día";
  bad.scenes[1].layers[0].items = ["a", "b", "c", "d", "e", "f"];
  const q = checkQuality(normalizeSpec(bad));
  const rules = q.issues.map((x) => x.rule);
  for (const r of ["gancho", "escena", "texto", "marca"]) assert.ok(rules.includes(r), `${r}: ${JSON.stringify(q.issues)}`);
  assert.ok(q.score < 60);
});

test("characters: platform presenters resolve by id with their folder and voices", async () => {
  const { CHARACTERS, characterById } = await import("../app/lib/video-engine/characters.mjs");
  const fs = await import("node:fs");
  for (const c of CHARACTERS) assert.ok(fs.existsSync(`${c.folder}/manifest.json`), c.id);
  assert.equal(characterById("presentador-01").voice.es, "em_alex");
  assert.equal(characterById("nadie"), null);
});
