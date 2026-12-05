import assert from "node:assert/strict";
import test from "node:test";
import { adviceToSpeech, pickVoice, speakableText } from "../app/lib/axira-voice.mjs";

test("speakableText removes markdown, refs, links and emojis", () => {
  const out = speakableText("**Hola** 👋 Revisa a Javier (C3, C7).\n- Llámalo hoy\nMás en https://www.axiomaisolutions.org/servicios");
  assert.equal(out, "Hola Revisa a Javier. Llámalo hoy. Más en axiomaisolutions.org");
});

test("speakableText cuts long answers at a sentence", () => {
  const long = "Primera oración corta. " + "Segunda oración bastante larga con detalles. ".repeat(20);
  const out = speakableText(long, 120);
  assert.ok(out.length <= 121);
  assert.match(out, /\.$/);
});

test("pickVoice prefers a female Spanish voice and never returns another language", () => {
  const voices = [
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Jorge - Spanish (Mexico)", lang: "es-MX" },
    { name: "Paulina", lang: "es-MX" },
    { name: "Google español", lang: "es-ES" },
  ];
  assert.equal(pickVoice(voices, "es").name, "Paulina");
  assert.equal(pickVoice(voices, "en").name, "Google US English");
  assert.equal(pickVoice([{ name: "Thomas", lang: "fr-FR" }], "es"), null);
  assert.equal(pickVoice(undefined, "es"), null);
});

test("adviceToSpeech reads the summary and top recommendations", () => {
  const text = adviceToSpeech({ resumen: "Tienes 3 clientes esperando.", recomendaciones: [{ accion: "Contesta a Javier." }, { accion: "Llama a Loraine" }, { accion: "No se lee" }] });
  assert.equal(text, "Tienes 3 clientes esperando. Te recomiendo: Contesta a Javier. Y también, Llama a Loraine.");
  assert.equal(adviceToSpeech(null), "");
});

test("Karina (es-PR) de Edge gana sobre las demás voces en español", async () => {
  const { pickVoice } = await import("../app/lib/axira-voice.mjs");
  const voices = [
    { name: "Google español de Estados Unidos", lang: "es-US" },
    { name: "Microsoft Paloma Online (Natural) - Spanish (United States)", lang: "es-US" },
    { name: "Microsoft Karina Online (Natural) - Spanish (Puerto Rico)", lang: "es-PR" },
    { name: "Microsoft Jenny Online (Natural) - English (United States)", lang: "en-US" },
  ];
  assert.match(pickVoice(voices, "es").name, /Karina/);
  assert.match(pickVoice(voices, "en").name, /Jenny/);
  assert.match(pickVoice(voices.filter((v) => !/Karina/.test(v.name)), "es").name, /Paloma/);
});
