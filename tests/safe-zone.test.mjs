// The safe-zone check must flag text the app interface covers and pass text inside the zone.
//   node --test tests/safe-zone.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkSafeZones, forbidden } from "../tools/video-engine/safe_zone.mjs";
import { normalizeSpec } from "../app/lib/video-engine/spec.mjs";

const FONTS = path.resolve("tools/video-engine/fonts");
const timed = (spec) => { let t = 0; spec.scenes.forEach((s) => { s.length = s.duration || 3; s.start = t; s.end = t + s.length; s.words = []; t += s.length; }); return t; };
const work = fs.mkdtempSync(path.join(os.tmpdir(), "sz-"));
const one = (dest, layer) => { const spec = normalizeSpec({ format: "9:16", destination: dest, scenes: [{ duration: 3, layers: [layer] }] }); return checkSafeZones(spec, timed(spec), { fontsDir: FONTS, workDir: work }); };

test("text at the bottom is flagged on TikTok", () => {
  const r = one("tiktok", { type: "text", style: "callout", text: "TEXTO MUY ABAJO", position: "bottom" });
  assert.equal(r.checked, true); assert.ok(r.issues.some((x) => x.zone === "abajo"), JSON.stringify(r.issues));
});
test("a centered title passes on TikTok and Reels", () => {
  for (const d of ["tiktok", "reels"]) assert.deepEqual(one(d, { type: "text", style: "title", text: "Hola" }).issues, [], d);
});
test("example promo is clean for tiktok/reels/shorts after the bullet fix", () => {
  const base = JSON.parse(fs.readFileSync("tools/video-engine/examples/promo-vertical.json", "utf8"));
  for (const d of ["tiktok", "reels", "shorts"]) { const spec = normalizeSpec({ ...base, destination: d }); assert.deepEqual(checkSafeZones(spec, timed(spec), { fontsDir: FONTS, workDir: work }).issues, [], d); }
});
test("TikTok zones scale with the frame and include the button column", () => {
  const z = forbidden("tiktok", 540, 960); assert.ok(z.some((r) => r[4] === "botones a la derecha"));
  assert.equal(Math.round(z[0][3]), 120);
});
