// Pooled word-level statistics from evaluate.mjs results. node summary.mjs results.json [more.json]
import fs from "node:fs";
const rows = process.argv.slice(2).flatMap(f => JSON.parse(fs.readFileSync(f, "utf8")));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
const stat = (errs) => { const ok = errs.filter(v => v !== null).map(Math.abs), n = errs.length; return { palabras: n, encontradas: ok.length, mediana: q(ok, 0.5), p75: q(ok, 0.75), p90: q(ok, 0.9), p95: q(ok, 0.95), menos50: +(ok.filter(v => v < 50).length / n * 100).toFixed(1), menos80: +(ok.filter(v => v < 80).length / n * 100).toFixed(1), sesgo: Math.round(errs.filter(v => v !== null).reduce((a, b) => a + b, 0) / ok.length) }; };
const out = {};
for (const [name, f] of [["todo", () => true], ["es", r => r.lang === "es"], ["en", r => r.lang === "en"], ["con_pausas", r => /pausas/.test(r.id)], ["ruido", r => /ruido/.test(r.id)], ["largos", r => /largo/.test(r.id)]]) {
  const rs = rows.filter(f);
  if (!rs.length) continue;
  out[name] = { audio: stat(rs.flatMap(r => r.errAudio)), estimado: stat(rs.flatMap(r => r.errEst)), silencio_audio: +(rs.reduce((a, r) => a + r.audio.silence, 0) / rs.length * 100).toFixed(2), silencio_estimado: +(rs.reduce((a, r) => a + r.estimado.silence, 0) / rs.length * 100).toFixed(2), pruebas: rs.length };
}
console.log(JSON.stringify(out, null, 1));
