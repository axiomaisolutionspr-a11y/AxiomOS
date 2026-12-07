// Simulated voice: word timings from syllable counts (~6 syll/s), optional word-boundary events.
(() => {
  const syl = w => Math.max(1, (w.toLowerCase().match(/[aeiouáéíóúü]+|y\b/g) || []).length);
  window.__voiceCfg = { boundaries: true, speed: 1 };
  window.__truth = [];
  function plan(text) {
    const real = (window.__tts || {})[text.trim()];
    if (real) return { words: real.words.map(w => ({ i: w.i, t: w.t + 25, w: w.w })), total: real.dur };
    const out = []; const re = /\S+/g; let m, t = 0;
    while ((m = re.exec(text))) {
      out.push({ i: m.index, t, w: m[0] });
      t += (75 + 60 * syl(m[0])) / window.__voiceCfg.speed;
      if (/[,;:]$/.test(m[0])) t += 210; if (/[.!?…]$/.test(m[0])) t += 320;
    }
    return { words: out, total: t };
  }
  window.__plan = plan;
  class U { constructor(t) { this.text = t; this.rate = 1; this.lang = "es-US"; } }
  const q = []; let cur = null, timers = [];
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: "Fake Local", lang: "es-US", localService: true, default: true }],
    onvoiceschanged: null,
    speak(u) { q.push(u); if (!cur) next(); },
    cancel() { timers.forEach(clearTimeout); timers = []; const c = cur; cur = null; q.length = 0; synth.speaking = false; if (c) c.onerror && c.onerror({ error: "interrupted" }); },
    pause() {}, resume() {},
  };
  function next() {
    cur = q.shift(); if (!cur) { synth.speaking = false; return; }
    const u = cur; synth.speaking = true;
    const p = plan(u.text);
    timers.push(setTimeout(() => {
      u.onstart && u.onstart({});
      const t0 = performance.now();
      for (const w of p.words) timers.push(setTimeout(() => {
        if (cur !== u) return;
        const face = window.__axiraAvatar?.current || window.__old?.current;
        const d = face?.probe ? face.probe(w.i) : null;
        window.__truth.push({ word: w.w, at: performance.now() - t0, drift: d });
        if (window.__voiceCfg.boundaries) u.onboundary && u.onboundary({ name: "word", charIndex: w.i });
      }, w.t));
      timers.push(setTimeout(() => { if (cur !== u) return; cur = null; u.onend && u.onend({}); next(); }, p.total + 60));
    }, 40));
  }
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = U;
})();
