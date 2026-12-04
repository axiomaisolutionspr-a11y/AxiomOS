// AxiomAI voice — Spanish text → IPA phonemes for the Kokoro voice model, written from scratch
// (no espeak-ng/GPL code), so it can ship inside a commercial web app and run in the browser.
//
// Spanish spelling is almost phonemic, so rules cover it: Latin-American / Caribbean defaults
// (seseo: c/z → s; yeísmo: ll → ʝ), allophones the model was trained with (b/d/g → β/ð/ɣ between
// vowels), nasal assimilation across words ("un bote" → um bote), diphthongs and stress marks
// (written accent, otherwise the regular penultimate/last-syllable rule).
// Input should already be in spoken form (see spoken.mjs: numbers, prices, phones…).

const STRONG = "aeoáéó", VOWELS = "aeiouáéíóúü", ACC = { á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u" };
const isV = (c) => c !== undefined && VOWELS.includes(c);

/** Words that are unstressed in speech (articles, clitics, short prepositions and conjunctions). */
const UNSTRESSED = new Set(["el", "la", "los", "las", "lo", "le", "les", "me", "te", "se", "nos", "os", "mi", "mis", "tu", "tus", "su", "sus", "de", "del", "a", "al", "en", "con", "por", "para", "sin", "y", "e", "o", "u", "ni", "que", "si", "un", "como", "cuando", "donde", "pero", "mas"]);

/** Splits a lowercase word into syllables (orthographic), returns [{ text, stressed }]. */
export function syllables(word) {
  const w = word;
  // nuclei: maximal vowel groups, split hiatus (two strong vowels, or accented weak vowel)
  const units = []; // { s, e } index ranges of vowel nuclei
  for (let i = 0; i < w.length; ) {
    if (!isV(w[i]) || (w[i] === "u" && (w[i - 1] === "q" || (w[i - 1] === "g" && "eéií".includes(w[i + 1] ?? ""))))) { i++; continue; }
    let j = i + 1;
    while (j < w.length && isV(w[j]) && !(w[j] === "u" && w[j - 1] === "q")) {
      const a = w[j - 1], b = w[j];
      const hiatus = (STRONG.includes(a) && STRONG.includes(b)) || "íú".includes(a) || "íú".includes(b);
      if (hiatus) break;
      j++;
    }
    units.push({ s: i, e: j });
    i = j;
  }
  if (!units.length) return [{ text: w, stressed: true }];
  // consonant clusters between nuclei: V-CV, VC-CV, but keep inseparable onsets (pr, bl, tr, ch, ll, rr…)
  const ONSET2 = /^(pr|pl|br|bl|fr|fl|tr|dr|cr|cl|gr|gl|kr|kl|ch|ll|rr|tl)$/;
  const cuts = [0];
  for (let k = 0; k < units.length - 1; k++) {
    const cons = w.slice(units[k].e, units[k + 1].s);
    let split;
    if (cons.length <= 1) split = units[k].e;
    else if (ONSET2.test(cons.slice(-2))) split = units[k + 1].s - 2;
    else split = units[k + 1].s - 1;
    cuts.push(split);
  }
  const syl = cuts.map((c, k) => w.slice(c, cuts[k + 1] ?? w.length));
  // stress: written accent, else penultimate if word ends in vowel/n/s, else last
  let st = syl.findIndex(s => /[áéíóú]/.test(s));
  if (st < 0) st = syl.length === 1 ? 0 : /[aeiouns]$/.test(w) ? syl.length - 2 : syl.length - 1;
  return syl.map((text, k) => ({ text, stressed: k === st }));
}

/** One word (lowercase letters) → IPA, with context: previous phoneme (for allophones). */
function wordIPA(word, prevEndsPause, nextWord, prevPhone = "") {
  const syl = syllables(word);
  const stressedWord = !UNSTRESSED.has(word) || syl.length > 2;
  let out = "", prevCh = prevEndsPause ? "#" : (prevPhone || "V"); // # = after pause
  const lastPh = () => out.replace(/[ˈˌ]/g, "").slice(-1);
  let pos = 0;
  for (const s of syl) {
    let mark = s.stressed && stressedWord;
    for (let i = 0; i < s.text.length; i++) {
      const g = pos + i, c = word[g], n = word[g + 1], p = word[g - 1];
      const prev = g === 0 ? prevCh : lastPh();
      const afterPauseOrNasal = prev === "#" || prev === "m" || prev === "n" || prev === "ŋ";
      const afterL = prev === "l";
      if (isV(c)) {
        if (c === "u" && (p === "q" || (p === "g" && "eéií".includes(n ?? "")))) continue; // que, gui
        const base = ACC[c] || c;
        // weak unaccented vowel next to another vowel → glide
        const glide = (base === "i" || base === "u") && !"íú".includes(c) && (isV(n) || isV(p)) && !(c === "ü");
        if (glide && isV(n) && !(p && isV(p) && !STRONG.includes(p))) { out += base === "i" ? "j" : "w"; continue; }
        if (glide && isV(p) && !isV(n)) { out += base === "i" ? "ɪ" : "ʊ"; continue; } // hoy, aunque (falling diphthong)
        if (mark) { out += "ˈ"; mark = false; } // stress mark right before the stressed vowel
        out += c === "ü" ? "u" : base;
        continue;
      }
      switch (c) {
        case "b": case "v": out += afterPauseOrNasal ? "b" : "β"; break;
        case "d": out += afterPauseOrNasal || afterL ? "d" : (g === word.length - 1 ? "d" : "ð"); break;
        case "g":
          if ("eéií".includes(n ?? "")) out += "x";
          else out += afterPauseOrNasal ? "ɡ" : "ɣ";
          break;
        case "c":
          if (n === "h") { out += "tʃ"; i++; }
          else if ("eéií".includes(n ?? "")) out += "s";
          else out += "k";
          break;
        case "q": out += "k"; break;
        case "z": out += "s"; break;
        case "s": out += "s"; break;
        case "j": out += "x"; break;
        case "h": break;
        case "l":
          if (n === "l") { out += "ʝ"; i++; } else out += "l";
          break;
        case "y":
          if (!n || !isV(n)) out += prev === "#" || !isV(p) ? "i" : "ɪ"; else out += "ʝ";
          break;
        case "ñ": out += "ɲ"; break;
        case "r":
          if (n === "r") { out += "r"; i++; }
          else if (g === 0 || p === "n" || p === "l" || p === "s") out += "r";
          else out += "ɾ";
          break;
        case "n": {
          const nx = n ?? (nextWord ? nextWord[0] : "");
          out += "bvpm".includes(nx) ? "m" : nx === "g" ? "ŋ" : "n";
          break;
        }
        case "m": out += "m"; break;
        case "x": out += "ks"; break;
        case "w": out += "w"; break;
        case "k": out += "k"; break;
        case "f": out += "f"; break;
        case "p": out += "p"; break;
        case "t": out += "t"; break;
        default: if (/\p{L}/u.test(c)) out += c;
      }
    }
    pos += s.text.length;
  }
  return out;
}

/** Spanish text (spoken form) → phoneme string in the model's alphabet. Punctuation . , ? ! kept. */
export function spanishToIPA(text) {
  const tokens = String(text ?? "").toLowerCase().replace(/[¡¿«»"“”()]/g, " ").match(/[\p{L}]+|[.,;:!?…—-]/gu) || [];
  const out = [];
  let pause = true;
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (!/\p{L}/u.test(t)) {
      const p = t === "…" ? "…" : t === ";" || t === ":" ? "," : t === "—" || t === "-" ? "," : t;
      if (out.length) out[out.length - 1] += p;
      pause = true;
      continue;
    }
    const next = tokens.slice(k + 1).find(x => /\p{L}/u.test(x));
    const prevPhone = out.length && !pause ? out[out.length - 1].replace(/[ˈˌ.,;:!?…]/g, "").slice(-1) : "";
    out.push(wordIPA(t, pause, /\p{L}/u.test(tokens[k + 1] ?? "") ? next : null, prevPhone));
    pause = false;
  }
  return out.join(" ");
}
