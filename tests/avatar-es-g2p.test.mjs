// Spanish → phonemes for the Kokoro voice (own code, no GPL). Reference: Kokoro's training phonemes
// (espeak "es") mapped to Caribbean/Latin-American Spanish (seseo, yeísmo). 97.7 % agreement on the QA corpus.
import assert from "node:assert/strict";
import test from "node:test";
import { spanishToIPA, syllables } from "../app/lib/avatar-engine/es-g2p.mjs";

test("stress, allophones, seseo and yeísmo", () => {
  assert.equal(spanishToIPA("Hola, soy Axira."), "ˈola, sˈoɪ aksˈiɾa.");
  assert.equal(spanishToIPA("Perfecto, señora Rodríguez."), "peɾfˈekto, seɲˈoɾa roðɾˈiɣes.");
  assert.equal(spanishToIPA("Llame al siete ocho siete."), "ʝˈame al sjˈete ˈotʃo sjˈete.");
  assert.equal(spanishToIPA("guerra, queso, gente, zapato, cielo"), "ɡˈera, kˈeso, xˈente, sapˈato, sjˈelo");
  assert.equal(spanishToIPA("un bote"), "um bˈote");
});

test("syllables and stress rule", () => {
  assert.deepEqual(syllables("comida").map(s => s.text), ["co", "mi", "da"]);
  assert.equal(syllables("comida").findIndex(s => s.stressed), 1);
  assert.equal(syllables("ciudad").findIndex(s => s.stressed), 1);
  assert.equal(syllables("rodríguez").findIndex(s => s.stressed), 1);
});
