// Grid search of the aligner thresholds on the QA corpus. node tune.mjs /tmp/axq
import { evaluate } from "./evaluate.mjs";
const dir = process.argv[2] || "/tmp/axq";
const grid = [];
for (const vDip of [6, 8, 10]) for (const vDipW of [2, 3]) for (const lDip of [6, 8, 10]) for (const durW of [1, 1.6, 2.5]) grid.push({ vDip, vDipW, lDip, lDipW: 2.5, durW, silCost: 0.8 });
const score = (rows) => {
  const by = (l) => rows.filter(r => r.lang === l);
  const m = (rs, f) => rs.reduce((s, r) => s + r.audio[f], 0) / rs.length;
  return { es: [m(by("es"), "med"), m(by("es"), "p90")], en: [m(by("en"), "med"), m(by("en"), "p90")] };
};
const res = [];
for (const g of grid) {
  const s = score(evaluate(dir, g));
  const obj = s.es[0] + s.en[0] + 0.3 * (s.es[1] + s.en[1]);
  res.push({ g, s, obj }); console.log(JSON.stringify(g), s.es.map(Math.round), s.en.map(Math.round), Math.round(obj));
}
res.sort((a, b) => a.obj - b.obj);
console.log("BEST", JSON.stringify(res[0]));
