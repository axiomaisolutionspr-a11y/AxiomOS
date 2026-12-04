// Regression tests: the renderer must never treat a failed, crashed, silent or slow auditor as approval.
//   node --test tests/avatar-gate.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAvatarAudit, exportVerdict } from "../tools/video-engine/avatar_gate.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-"));
// fake auditors: same CLI as tools/avatar-qa/audit.py (clip --gate --mode M --json OUT ...)
const fake = (name, body) => { const f = path.join(dir, name + ".py"); fs.writeFileSync(f, `import sys, json, time\nargs = sys.argv[1:]\nout = args[args.index("--json") + 1]\nmode = args[args.index("--mode") + 1]\n${body}\n`); return f; };
const verdict = (pass, status, extra = "") => `json.dump({"gate_verdict": {"gate_pass": ${pass}, "status": "${status}", "mode": mode, "fails": ${status === "FALLA" ? '["torso_flow_still_pct"]' : "[]"}, "no_evaluado": ${status === "NO_EVALUADO" ? '["long_pause_artic"]' : "[]"}, "blocking": ${pass ? "[]" : '["x"]'}}${extra}}, open(out, "w"))`;
const A = {
  ok: fake("ok", `${verdict("True", "APROBADO")}\nsys.exit(0)`),
  fail: fake("fail", `${verdict("False", "FALLA")}\nsys.exit(2)`),
  unevaluated: fake("uneval", `${verdict("False", "NO_EVALUADO")}\nsys.exit(3)`),
  crash: fake("crash", `raise RuntimeError("mediapipe roto")`),
  nojson: fake("nojson", `sys.exit(0)`),
  slow: fake("slow", `time.sleep(5)\n${verdict("True", "APROBADO")}`),
  liar: fake("liar", `${verdict("False", "FALLA")}\nsys.exit(0)`),
};
const run = (script, extra = {}) => runAvatarAudit("clip.mp4", path.join(dir, "r.json"), { script, ...extra });

test("valid export is approved", () => { const r = run(A.ok); assert.equal(r.status, "APROBADO"); assert.equal(r.gate_pass, true); });
test("failing clip (frozen torso) is FALLA", () => { const r = run(A.fail); assert.equal(r.status, "FALLA"); assert.equal(r.gate_pass, false); assert.deepEqual(r.fails, ["torso_flow_still_pct"]); });
test("missing pause → NO_EVALUADO, not approved", () => { const r = run(A.unevaluated, { mode: "comercial" }); assert.equal(r.status, "NO_EVALUADO"); assert.equal(r.gate_pass, false); });
test("auditor crash → ERROR_AUDITOR", () => { const r = run(A.crash); assert.equal(r.status, "ERROR_AUDITOR"); assert.equal(r.gate_pass, false); });
test("no JSON → SIN_JSON", () => { const r = run(A.nojson); assert.equal(r.status, "SIN_JSON"); assert.equal(r.gate_pass, false); });
test("timeout → TIMEOUT", () => { const r = run(A.slow, { timeoutMs: 800 }); assert.equal(r.status, "TIMEOUT"); assert.equal(r.gate_pass, false); });
test("exit code and JSON disagree → ERROR_AUDITOR", () => { const r = run(A.liar); assert.equal(r.status, "ERROR_AUDITOR"); });
test("a stale report from a previous run is never read", () => {
  fs.writeFileSync(path.join(dir, "r.json"), JSON.stringify({ gate_verdict: { gate_pass: true, status: "APROBADO" } }));
  assert.equal(run(A.nojson).status, "SIN_JSON");
});

test("export verdict: preview allows identified fallback and NO_EVALUADO, blocks FALLA", () => {
  const ok = { status: "APROBADO" }, ne = { status: "NO_EVALUADO", blocking: ["long_pause_artic"] }, fa = { status: "FALLA", blocking: ["blur_ratio"] };
  assert.equal(exportVerdict([{ scene: 1, audit: ok }, { scene: 2, fallback: "avatar de fotos" }, { scene: 3, audit: ne }], "preview").approved, true);
  assert.equal(exportVerdict([{ scene: 1, audit: fa }], "preview").approved, false);
});
test("export verdict: comercial blocks fallback, NO_EVALUADO and errors", () => {
  assert.equal(exportVerdict([{ scene: 1, audit: { status: "APROBADO" } }], "comercial").label, "APROBADO_COMERCIAL");
  assert.equal(exportVerdict([{ scene: 1, fallback: "avatar de fotos" }], "comercial").approved, false);
  assert.equal(exportVerdict([{ scene: 1, audit: { status: "NO_EVALUADO" } }], "comercial").approved, false);
  assert.equal(exportVerdict([{ scene: 1, audit: { status: "TIMEOUT" } }], "comercial").approved, false);
});
