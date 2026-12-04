import test from "node:test";
import assert from "node:assert/strict";
import { visemeKeyframes, visemeShape } from "../app/lib/avatar-engine/azure-visemes.mjs";
import { weightsAt } from "../app/lib/avatar-engine/phonetics.mjs";

test("bilabials close the lips and silence rests", () => {
  assert.deepEqual(visemeShape(21), ["mbp", 1]);
  assert.equal(visemeShape(0)[0], "rest");
  assert.equal(visemeShape(99)[0], "half");
});

test("keyframes sit inside each sound and end at rest", () => {
  // "mamá": m(21) a(2) m(21) a(2) silence(0)
  const keys = visemeKeyframes([{ ms: 0, id: 21 }, { ms: 80, id: 2 }, { ms: 200, id: 21 }, { ms: 270, id: 2 }, { ms: 420, id: 0 }]);
  assert.ok(keys.every((k, i) => i === 0 || k.t >= keys[i - 1].t));
  assert.equal(keys.at(-1).shape, "rest");
  const atA = weightsAt(keys, keys[1].t);
  assert.ok(atA.a > 0.8, "mouth open on the vowel");
  const atM = weightsAt(keys, keys[2].t);
  assert.ok(atM.mbp > 0.9, "lips closed on the m");
});

test("unsorted events are handled", () => {
  const keys = visemeKeyframes([{ ms: 300, id: 4 }, { ms: 0, id: 21 }]);
  assert.equal(keys[0].shape, "mbp");
});
