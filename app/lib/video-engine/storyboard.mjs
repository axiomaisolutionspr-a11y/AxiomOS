// AxiomAI Video Engine — writer: idea or script → scenes (storyboard) → video spec.
// Two paths, same output:
//   1) planFromScript(): rules only, no AI, no cost — always available.
//   2) any language model filling STORYBOARD_SCHEMA with storyboardInstructions(); the model is
//      replaceable (OpenAI today, an open model on our own servers tomorrow) without touching the engine.

/** JSON schema (strict) the AI writer must return. */
export const STORYBOARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "scenes"],
  properties: {
    title: { type: "string" },
    scenes: {
      type: "array",
      minItems: 2,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["role", "voiceover", "headline", "bullets", "visual"],
        properties: {
          role: { type: "string", enum: ["hook", "problem", "solution", "feature", "proof", "offer", "cta"] },
          voiceover: { type: "string", description: "Lo que se dice. 8 a 30 palabras. Español natural de Puerto Rico si lang=es." },
          headline: { type: "string", description: "Texto corto en pantalla, máximo 6 palabras. Vacío si no hace falta." },
          bullets: { type: "array", maxItems: 4, items: { type: "string" }, description: "Máximo 4 frases de 1 a 4 palabras." },
          visual: { type: "string", description: "Descripción breve de la imagen de fondo ideal (para buscar o generar)." },
        },
      },
    },
  },
};

/** Instructions for the AI writer (Spanish; the model answers in `lang`). */
export function storyboardInstructions({ lang = "es", format = "9:16", seconds = 30, tone = "cercano y profesional", business = "" } = {}) {
  const scenes = Math.max(3, Math.min(10, Math.round(seconds / 6)));
  return [
    `Eres guionista de videos cortos para pequeños negocios${lang === "es" ? " de Puerto Rico. Escribe en español natural de Puerto Rico (claro, cálido, sin exagerar)" : ". Write in natural US English"}.`,
    `Formato ${format}, duración objetivo ${seconds} segundos (≈ ${Math.round(seconds * 2.4)} palabras habladas en total), ${scenes} escenas.`,
    "Estructura: gancho en los primeros 3 segundos → problema o necesidad → solución → beneficios concretos → oferta o prueba → llamada a la acción con un solo paso claro.",
    "El texto en pantalla resume, no repite la voz palabra por palabra. Títulos de máximo 6 palabras. Viñetas de 1 a 4 palabras.",
    "No inventes precios, teléfonos, direcciones, testimonios ni datos que no estén en la información del negocio. Si faltan, omítelos.",
    `Tono: ${tone}.`,
    business ? `Información del negocio (única fuente de datos):\n${business}` : "",
  ].filter(Boolean).join("\n");
}

/** Sentences; a period between digits ($39.99, 2.5) or in a web address does not end a sentence. */
const sentencesOf = (t) => String(t).replace(/(\d)\.(\d)/g, "$1\u2024$2").replace(/(\w)\.(com|org|net|pr|io|co)\b/gi, "$1\u2024$2")
  .split(/(?<=[.!?])\s+/).map(s => s.replace(/\u2024/g, ".").trim()).filter(Boolean);
const words = (s) => s.split(/\s+/).filter(Boolean);
const STOP = new Set(["el", "la", "los", "las", "un", "una", "de", "del", "y", "o", "a", "en", "con", "por", "para", "que", "tu", "su", "tus", "sus", "es", "son", "al", "lo", "se", "te", "mi", "más", "muy", "the", "a", "an", "and", "or", "of", "to", "in", "for", "with", "your", "is", "are"]);

/** Short on-screen headline from a sentence: a name in it ("Taller Ramos") or its first 2–5 words. */
export function headlineOf(sentence) {
  const q = /\?\s*$/.test(sentence.trim());
  const clean = sentence.replace(/[¿?¡!.,:;]+/g, " ").replace(/\s+/g, " ").trim();
  const ws = words(clean);
  const name = clean.match(/(?:^|\s)((?:[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)(?:\s+(?:de|del|la|y)?\s*[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)+)/);
  if (name && words(name[1]).length <= 4 && clean.indexOf(name[1]) > 0) return name[1];
  let pick = ws.slice(0, Math.min(5, ws.length));
  while (pick.length > 2 && STOP.has(pick[pick.length - 1].toLowerCase())) pick.pop();
  while (pick.length > 2 && STOP.has(pick[0].toLowerCase()) && !q) pick.shift();
  const out = pick.join(" ");
  return q ? `¿${out}?` : out[0].toUpperCase() + out.slice(1);
}

/** Enumerations ("WhatsApp, Messenger e Instagram") become bullets. */
export function bulletsOf(sentence) {
  const m = sentence.match(/(?:[^,:]+,\s*){1,}[^,]+?\s+(?:y|e|o|and|or)\s+[^,.!?]+/);
  if (!m) return [];
  const parts = m[0].split(/,\s*|\s+(?:y|e|o|and|or)\s+/).map(p => p.trim()).filter(Boolean);
  const head = words(parts[0]).filter((w, k) => !(k === 0 && /(mos|amos|emos|imos)$/i.test(w))); // "Hacemos frenos" → "frenos"
  parts[0] = head.slice(-Math.min(3, head.length)).join(" ");
  // first item: from its first capitalized word on ("Contesta WhatsApp" → "WhatsApp");
  // last item: cut where the list ends ("Instagram las 24 horas" → "Instagram")
  const fw = words(parts[0]), cap = fw.findIndex((w, k) => k > 0 && /^[A-ZÁÉÍÓÚÑ]/.test(w));
  if (cap > 0) parts[0] = fw.slice(cap).join(" ");
  const lw = words(parts[parts.length - 1]), stop = lw.findIndex((w, k) => k > 0 && (STOP.has(w.toLowerCase()) || /^\d/.test(w)));
  if (stop > 0) parts[parts.length - 1] = lw.slice(0, stop).join(" ");
  const items = parts.map(p => words(p).slice(0, 4).join(" ").replace(/[.!?]$/, ""));
  return items.length >= 3 && items.length <= 5 && items.every(i => i.length <= 28) ? items.map(i => i[0].toUpperCase() + i.slice(1)) : [];
}

const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/;
const PRICE = /\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:\/|al|por)\s*(?:mes|month))?/i;
const URL = /\b[\w-]+\.(?:com|org|net|pr|io|co)(?:\/\S*)?/i;

/** Script → storyboard without AI. Groups sentences into scenes of ~6–28 words. */
// Scenes of 10 s or less (like Google Vids): ≈24 words of voiceover at a natural pace (2.6 words/s).
export const SCENE_MAX_S = 10;
export const SCENE_MAX_WORDS = 24;

/** Splits a sentence longer than max words at commas/conjunctions (never in the middle of a number). */
function splitLong(s, max) {
  if (words(s).length <= max) return [s];
  const parts = s.split(/(?<=[,;:])\s+|\s+(?=(?:y|pero|porque|para que|and|but|because)\s)/i).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && words(last).length + words(p).length <= max) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
  }
  // still too long (no commas): cut by word count
  return out.flatMap((p) => { const w = words(p); if (w.length <= max) return [p]; const r = []; for (let i = 0; i < w.length; i += max) r.push(w.slice(i, i + max).join(" ")); return r; });
}

export function planFromScript(script, { maxWords = SCENE_MAX_WORDS } = {}) {
  const sents = sentencesOf(script).flatMap((s) => splitLong(s, maxWords));
  const groups = [];
  for (const s of sents) {
    const last = groups[groups.length - 1];
    // offers and contact data always get their own scene
    const special = PRICE.test(s) || PHONE.test(s) || URL.test(s);
    const lastSpecial = last && last.some(x => PRICE.test(x) || PHONE.test(x) || URL.test(x));
    if (last && !special && !lastSpecial && words(last.join(" ")).length + words(s).length <= maxWords && words(s).length < 9) last.push(s);
    else groups.push([s]);
  }
  return {
    title: headlineOf(sents[0] || "Video"),
    scenes: groups.map((g, i) => {
      const text = g.join(" ");
      const isLast = i === groups.length - 1;
      const phone = text.match(PHONE)?.[0], price = text.match(PRICE)?.[0], url = text.match(URL)?.[0];
      const bullets = phone || price || url ? [] : bulletsOf(text);
      const role = i === 0 ? "hook" : isLast && (phone || url) ? "cta" : price ? "offer" : bullets.length ? "feature" : "solution";
      return { role, voiceover: text, headline: role === "cta" ? (phone || url) : role === "offer" ? price : bullets.length ? "" : headlineOf(g[0]), bullets, visual: "" , price, phone, url };
    }),
  };
}

/** Storyboard → video spec. images: optional list of image paths used as backgrounds in order. */
export function specFromStoryboard(sb, { format = "9:16", lang = "es", brand = {}, music = null, images = [], presenter = null,
  textOverlay = true, captions = true, character = null, destination = null } = {}) {
  // backgrounds always from the brand: dark → primary, primary → dark, dark → mixed
  const P = brand.primary || "#2F6BFF", D = brand.secondary || "#070B1A";
  const mix = (a, b, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
  const pal = [[D, P], [P, D], [D, mix(D, P, 0.5)]];
  const transitions = ["fade", "slideup", "slideleft", "circleopen", "wipeleft"];
  let img = 0;
  return {
    title: sb.title, format, lang, brand, music, destination,
    captions: { enabled: !!captions, style: "karaoke", position: "bottom" },
    scenes: sb.scenes.map((sc, i) => {
      const layers = [];
      if (sc.role === "cta") {
        if (sc.headline) layers.push({ type: "text", style: "cta", text: sc.headline, start: 0.6 });
        layers.push({ type: "text", style: "title", text: lang === "en" ? "Contact us" : "¡Contáctanos!", anim: "pop", position: "top" });
      } else if (sc.role === "offer" && sc.headline) {
        layers.push({ type: "text", style: "callout", text: sc.headline, anim: "pop", position: "top" });
      } else if (sc.bullets?.length) {
        layers.push({ type: "text", style: "bullets", items: sc.bullets, start: 0.5 });
      } else if (sc.headline) {
        layers.push({ type: "text", style: "title", text: sc.headline, anim: i === 0 ? "pop" : "slide-up", position: "top" });
      }
      if (presenter && (i === 0 || sc.role === "cta")) layers.push({ type: "presenter", avatar: presenter, position: i === 0 ? "right" : "circle-br" });
      // a platform character speaking full-screen (first scene and closing), the rest shows the content
      if (character && (i === 0 || sc.role === "cta")) layers.push({ type: "talking", face: character, position: "full" });
      // "no text on screen" option: keep only voice, captions (if on), people and backgrounds
      if (!textOverlay) for (let k = layers.length - 1; k >= 0; k--) if (layers[k].type === "text") layers.splice(k, 1);
      const useImg = images.length && (sc.role !== "cta") && (i % 2 === 0 || images.length > sb.scenes.length / 2);
      const background = useImg ? { type: "image", src: images[img++ % images.length], dim: 0.45 } : { type: "gradient", colors: pal[i % pal.length] };
      return { voiceover: sc.voiceover, background, layers, transition: i === 0 ? "none" : transitions[i % transitions.length] };
    }),
  };
}
