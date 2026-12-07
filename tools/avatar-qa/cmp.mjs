import { buildKeyframes, timeAtIndex, keyframesDuration } from "/home/claude/axiomos/app/lib/avatar-engine/phonetics.mjs";
import fs from "fs";
const idx = JSON.parse(fs.readFileSync("/tmp/axq/tts/index.json"));
for (const tag of ["normal","fast","slow"]) {
  let ratios=[], errs=[];
  for (const r of idx.filter(x=>x.tag===tag)) {
    const k = buildKeyframes(r.text, r.lang);
    const tl = r.words.map(w=>timeAtIndex(k,w.i)); const real=r.words.map(w=>w.t);
    // first audible ~ first word; ratio of spans
    const ratio = (tl.at(-1)-tl[0])/(real.at(-1)-real[0]||1); ratios.push(ratio);
    r.words.forEach((w,j)=>errs.push(Math.abs((tl[j]-tl[0])/ratio-(real[j]-real[0]))));
    if(tag==="normal") console.log(r.lang, r.text.slice(0,30).padEnd(30), "tl", Math.round(keyframesDuration(k)), "audio", Math.round(r.dur), "ratio", ratio.toFixed(2), "per-word", r.words.map((w,j)=>Math.round(tl[j]/ratio)-w.t).join(","));
  }
  errs.sort((a,b)=>a-b);
  console.log(tag, "ratio mean", (ratios.reduce((a,b)=>a+b)/ratios.length).toFixed(2), "min", Math.min(...ratios).toFixed(2), "max", Math.max(...ratios).toFixed(2), "word err (ideal speed) median", Math.round(errs[errs.length>>1]), "p90", Math.round(errs[Math.floor(errs.length*.9)]));
}
