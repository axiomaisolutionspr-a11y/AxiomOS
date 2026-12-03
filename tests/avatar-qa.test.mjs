// Delivery gate of the avatar audit: the old office video must fail, the new one and a real recording must pass.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const gate = (f) => {
  const py = `import json,sys; sys.path.insert(0,'tools/avatar-qa'); import audit; g=audit.gate(json.load(open('${f}'))); print(json.dumps([x['check'] for x in g if not x['ok']]))`;
  const r = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test("gate rejects the old office video for the defects found in the audit", () => {
  const fails = gate("docs/avatar-engine/evidence/auditoria_antes_rolando_oficina.json");
  for (const k of ["long_pause_artic", "blur_ratio", "seam_score", "av_abs_ms", "blinks_per_min"]) assert.ok(fails.includes(k), k);
});

test("gate passes the corrected video and a real recording of the same person", () => {
  assert.deepEqual(gate("docs/avatar-engine/evidence/auditoria_despues_rolando_oficina_v2.json"), []);
  assert.deepEqual(gate("docs/avatar-engine/evidence/auditoria_humano_rolando_a.json"), []);
});
