window.__spoken = []; window.__recs = [];
const synth = { speaking: false, q: [], cur: null,
  getVoices() { return [{ name: "Karina", lang: "es-PR" }]; },
  speak(u) { this.q.push(u); if (!this.cur) this._next(); },
  _next() { const u = this.q.shift(); if (!u) { this.cur = null; this.speaking = false; return; }
    this.cur = u; this.speaking = true; window.__spoken.push(u.text);
    u._t = setTimeout(() => { if (this.cur !== u) return; this.cur = null; this.speaking = false; u.onend && u.onend({}); if (!this.cur) this._next(); }, 25 * u.text.length); },
  cancel() { const u = this.cur; this.q.forEach((x) => x.onerror && x.onerror({ error: "canceled" })); this.q = []; this.cur = null; this.speaking = false;
    if (u) { clearTimeout(u._t); window.__spoken.push("<<CORTADA>>"); u.onerror && u.onerror({ error: "interrupted" }); } },
};
Object.defineProperty(window, "speechSynthesis", { value: synth });
window.SpeechSynthesisUtterance = function (t) { this.text = t; };
class Rec { constructor() { this.active = false; window.__recs.push(this); this.results = []; }
  start() { this.active = true; } stop() { if (!this.active) return; this.active = false; setTimeout(() => this.onend && this.onend(), 10); }
  abort() { if (!this.active) return; this.active = false; setTimeout(() => this.onend && this.onend(), 10); } }
window.SpeechRecognition = Rec;
window.__say = (text, final = true) => { const r = [...window.__recs].reverse().find((x) => x.active); if (!r) return "nadie escucha";
  const res = [{ transcript: text }]; res.isFinal = final; r.results = [res]; r.onresult({ results: r.results });
  if (!r.continuous && final) setTimeout(() => r.stop(), 20); return r.continuous ? "duplex" : "normal"; };
