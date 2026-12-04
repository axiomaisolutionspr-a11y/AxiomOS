import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

process.env.VIDEO_STUDIO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "studio-"));
const { server } = await import("../tools/video-studio/server.mjs");
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const post = (p, b, raw) => fetch(base + p, { method: "POST", headers: raw ? {} : { "content-type": "application/json" }, body: raw ? b : JSON.stringify(b) });
test.after(() => server.close());

test("studio: capabilities report what is really available (pending items are not faked)", async () => {
  const c = await (await fetch(base + "/api/capabilities")).json();
  assert.equal(typeof c.writerAI, "boolean");
  assert.equal(c.gpuWorker, !!process.env.AXIOM_GPU_WORKER);
  assert.ok(c.characters.some((x) => x.id === "rolando"));
});

test("studio: idea → editable scenes with options; quality check; empty idea is rejected", async () => {
  const r = await post("/api/storyboard", { text: "¿Tu carro hace ruido? En Taller Ramos lo arreglamos hoy. Llámanos al 787-555-0142.", options: { format: "9:16", destination: "reels", textOverlay: false, captions: true } });
  const d = await r.json();
  assert.ok(d.spec.scenes.length >= 2);
  assert.ok(d.spec.scenes.every((sc) => sc.layers.every((l) => l.type !== "text")), "no on-screen text option");
  const q = await (await post("/api/check", d.spec)).json();
  assert.ok(q.score >= 0 && Array.isArray(q.issues));
  assert.equal((await post("/api/storyboard", { text: "  " })).status, 400);
});

test("studio: uploads only accept media formats and keep safe names", async () => {
  const bad = await post("/api/upload?name=../../x.sh", "echo", true);
  assert.equal(bad.status, 400);
  const ok = await (await post("/api/upload?name=mi%20logo.png", new Uint8Array([137, 80, 78, 71]), true)).json();
  assert.match(ok.src, /mi_logo\.png$/);
  assert.equal(ok.kind, "image");
});

test("studio: invalid spec is refused before queueing; unknown job is 404", async () => {
  assert.equal((await post("/api/render", { scenes: [] })).status, 400);
  assert.equal((await fetch(base + "/api/jobs/nada")).status, 404);
});
