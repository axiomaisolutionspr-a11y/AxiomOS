// AxiomAI Video Engine — quality check before (and after) rendering.
// Turns the rules of docs/video-engine/CURRICULO_VIDEO_IA.md and LO_QUE_FUNCIONO.md into automatic
// warnings, so every video leaves the platform clean: hook in the first 3 s, readable text, length
// that fits the destination, captions on vertical, call to action and "Powered by" at the end.
// Pure functions (browser and Node). Messages in Spanish (they are shown to the user in the editor).

/** Destinations: format and recommended/maximum length (s). Ads: 21–34 s is the sweet spot. */
export const DESTINATIONS = {
  "tiktok-ad": { format: "9:16", ideal: [21, 34], max: 60, label: "Anuncio TikTok" },
  tiktok: { format: "9:16", ideal: [15, 60], max: 600, label: "TikTok" },
  reels: { format: "9:16", ideal: [15, 60], max: 180, label: "Instagram/Facebook Reels" },
  shorts: { format: "9:16", ideal: [15, 60], max: 180, label: "YouTube Shorts" },
  whatsapp: { format: "9:16", ideal: [10, 60], max: 90, label: "Estado de WhatsApp" },
  youtube: { format: "16:9", ideal: [30, 600], max: 7200, label: "YouTube" },
  web: { format: "16:9", ideal: [20, 120], max: 7200, label: "Página web" },
};

const words = (t) => String(t || "").trim().split(/\s+/).filter(Boolean);
const SPEECH_WPS = 2.6; // natural Spanish/English voiceover ≈ 150–160 words per minute

/** Estimated scene length before rendering (voice sets it when there is voiceover). */
export function estimatedLength(sc) {
  const fromVoice = sc.voiceover ? words(sc.voiceover).length / SPEECH_WPS + 0.6 : 0;
  return Math.max(sc.duration || 0, fromVoice, sc.voiceover ? 0 : 4);
}

/**
 * spec: normalized spec (normalizeSpec). rendered (optional): scenes with real .length after the voice
 * was synthesized. Returns { score 0–100, issues: [{ level: "error"|"aviso"|"idea", rule, msg }] }.
 */
export function checkQuality(spec, rendered = null) {
  const issues = [];
  const add = (level, rule, msg) => issues.push({ level, rule, msg });
  const vertical = spec.h > spec.w;
  const scenes = spec.scenes;
  const lens = scenes.map((sc, i) => rendered?.[i]?.length ?? estimatedLength(sc));
  const total = lens.reduce((a, b) => a + b, 0) - Math.max(0, scenes.length - 1) * 0.4;

  // destination: format and length
  const dest = DESTINATIONS[spec.destination];
  if (dest) {
    if (dest.format !== spec.format) add("error", "formato", `${dest.label} usa formato ${dest.format}; el video está en ${spec.format}.`);
    if (total > dest.max) add("error", "duración", `${dest.label} admite hasta ${dest.max} s; el video dura unos ${Math.round(total)} s.`);
    else if (total < dest.ideal[0] || total > dest.ideal[1]) add("aviso", "duración", `Para ${dest.label} lo ideal es ${dest.ideal[0]}–${dest.ideal[1]} s; el video dura unos ${Math.round(total)} s.`);
  }

  // hook: something on screen and something said in the first 3 s
  const first = scenes[0];
  if (first) {
    const t0 = Math.min(...first.layers.filter((l) => l.type === "text").map((l) => l.start ?? 0.15), Infinity);
    if (!(t0 <= 1)) add("aviso", "gancho", "La primera escena no muestra texto en el primer segundo: el gancho debe verse antes de 3 s.");
    if (first.voiceover && words(first.voiceover).length / SPEECH_WPS > 3.5) add("aviso", "gancho", "La primera frase es larga: el gancho debe decirse en menos de 3 s (unas 8 palabras).");
    if (!first.voiceover && !t0) add("aviso", "gancho", "La primera escena no tiene voz ni texto.");
  }

  scenes.forEach((sc, i) => {
    const n = i + 1;
    for (const l of sc.layers) {
      if (l.type !== "text") continue;
      if (l.style === "title" && words(l.text).length > 7) add("aviso", "texto", `Escena ${n}: el título tiene ${words(l.text).length} palabras; en pantalla, 7 o menos se leen de un vistazo.`);
      if (l.style === "bullets") {
        const items = Array.isArray(l.items) ? l.items : String(l.text).split(/\n|•|;/).filter((s) => s.trim());
        if (items.length > 5) add("aviso", "texto", `Escena ${n}: ${items.length} viñetas; usa 5 o menos (o divide la escena).`);
        items.forEach((it) => { if (words(it).length > 5) add("idea", "texto", `Escena ${n}: la viñeta "${it}" es larga; 2–4 palabras se leen mejor.`); });
      }
      if (l.style === "subtitle" && words(l.text).length > 14) add("aviso", "texto", `Escena ${n}: el subtítulo es largo (${words(l.text).length} palabras).`);
    }
    // reading time: on-screen words need ≈ 0.3 s each plus 1 s, on top of the entrance animation
    const onScreen = sc.layers.filter((l) => l.type === "text").reduce((a, l) => a + words(l.text || (l.items || []).join(" ")).length, 0);
    if (onScreen && lens[i] < 1 + onScreen * 0.3) add("aviso", "lectura", `Escena ${n}: ${onScreen} palabras en pantalla en ${lens[i].toFixed(1)} s; no da tiempo a leerlas.`);
    if (rendered?.[i]?.length && sc.voiceover) {
      const wps = words(sc.voiceover).length / rendered[i].length;
      if (wps > 3.6) add("aviso", "ritmo", `Escena ${n}: la voz va rápida (${wps.toFixed(1)} palabras/s).`);
    }
    if (lens[i] > 10.5) add("aviso", "escena", `Escena ${n}: dura unos ${lens[i].toFixed(0)} s; las escenas son de 10 s o menos (divide la voz en dos escenas).`);
    if (lens[i] > 9 && sc.layers.length <= 1 && sc.background.type !== "video") add("idea", "ritmo", `Escena ${n}: ${lens[i].toFixed(0)} s con la misma imagen; en video corto conviene cambiar de plano cada 3–6 s.`);
  });

  if (vertical && !spec.captions.enabled) add("aviso", "subtítulos", "En vertical la mayoría mira sin sonido: activa los subtítulos.");
  const last = scenes[scenes.length - 1];
  if (last && !last.layers.some((l) => l.type === "text" && l.style === "cta")) add("idea", "cierre", "La última escena no tiene llamada a la acción (teléfono, enlace o \"escríbenos\").");
  if (!spec.brand.poweredBy) add("error", "marca", "Falta el sello \"Powered by AxiomAI\" al final (regla de la empresa).");

  const weight = { error: 25, aviso: 8, idea: 3 };
  const score = Math.max(0, 100 - issues.reduce((a, x) => a + weight[x.level], 0));
  return { score, total: Math.round(total * 10) / 10, issues };
}
