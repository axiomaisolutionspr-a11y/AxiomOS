// AxiomAI Video Engine — the avatar quality gate as the renderer sees it.
//
// Before (QA V6 review, 3-dic-2026): humanize() ran `audit.py --gate` and ignored its exit code, so a clip that
// failed — or an auditor that crashed — was used as if approved. Now every audit returns one explicit state:
//   APROBADO      gate passed in the requested mode
//   FALLA         at least one check FAIL
//   NO_EVALUADO   required checks could not be measured (blocks only in "comercial")
//   ERROR_AUDITOR the auditor exited with an error            ┐
//   TIMEOUT       the auditor did not finish in time          ├ never treated as approved
//   SIN_JSON      no / unreadable JSON report                 ┘
// Modes: "preview" (drafts: identified fallbacks allowed, export marked as preview) and "comercial" (strict: any
// non-APROBADO avatar scene or any fallback blocks the approved export).
import { spawnSync } from "node:child_process";
import fs from "node:fs";

export const QA_MODES = ["preview", "comercial"];

export function runAvatarAudit(clip, jsonPath, { script, python = "python3", timeoutMs = 1800 * 1000, mode = "preview", refJson, text, lang } = {}) {
  try { fs.rmSync(jsonPath, { force: true }); } catch { /* stale report must never be read as this one */ }
  const args = [script, clip, "--gate", "--mode", mode, "--json", jsonPath];
  if (refJson && fs.existsSync(refJson)) args.push("--ref-json", refJson);
  if (text) args.push("--text", text);
  const r = spawnSync(python, args, { stdio: ["ignore", "ignore", "pipe"], timeout: timeoutMs, maxBuffer: 1 << 26 });
  const base = { clip, mode, exit: r.status, report: jsonPath };
  if (r.error?.code === "ETIMEDOUT" || r.signal === "SIGTERM") return { ...base, status: "TIMEOUT", gate_pass: false, detail: `más de ${Math.round(timeoutMs / 1000)} s` };
  if (r.error) return { ...base, status: "ERROR_AUDITOR", gate_pass: false, detail: String(r.error.message || r.error) };
  let j = null;
  try { j = JSON.parse(fs.readFileSync(jsonPath, "utf8")); } catch { /* handled below */ }
  if (![0, 2, 3].includes(r.status)) return { ...base, status: "ERROR_AUDITOR", gate_pass: false, detail: String(r.stderr || "").slice(-400) };
  if (!j || !j.gate_verdict) return { ...base, status: "SIN_JSON", gate_pass: false, detail: "el auditor no dejó un reporte válido" };
  const v = j.gate_verdict;
  // exit code and JSON must agree; if not, trust neither
  const agrees = (r.status === 0) === (v.gate_pass === true);
  if (!agrees) return { ...base, status: "ERROR_AUDITOR", gate_pass: false, detail: `código ${r.status} y reporte (${v.status}) no coinciden` };
  return { ...base, status: v.status, gate_pass: v.gate_pass === true, fails: v.fails || [], no_evaluado: v.no_evaluado || [], blocking: v.blocking || [] };
}

/** Final verdict for the whole video. scenes = [{ scene, audit?, fallback? }]. */
export function exportVerdict(scenes, mode = "preview") {
  const problems = [];
  for (const s of scenes) {
    if (s.fallback) problems.push({ scene: s.scene, kind: "fallback", detail: s.fallback });
    if (s.audit && s.audit.status !== "APROBADO") problems.push({ scene: s.scene, kind: s.audit.status, detail: (s.audit.blocking || []).join(", ") || s.audit.detail || "" });
  }
  const hard = problems.filter((p) => ["FALLA", "ERROR_AUDITOR", "TIMEOUT", "SIN_JSON"].includes(p.kind));
  const approved = mode === "comercial" ? problems.length === 0 : hard.length === 0;
  return { mode, approved, label: approved ? (mode === "comercial" ? "APROBADO_COMERCIAL" : "PREVIEW") : "NO_APROBADO", problems };
}
