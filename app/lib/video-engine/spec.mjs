// AxiomAI Video Engine — the video description ("spec"). Any video on the platform is a list of
// scenes; each scene has a background, layers (text, image, presenter), an optional voiceover and
// captions. The same spec is produced by the editor, by templates, or by an AI writer, and rendered
// by tools/video-engine/render-video.mjs. Pure functions (browser and Node).

import { DESTINATIONS } from "./quality.mjs";

export const FORMATS = {
  "16:9": { w: 1920, h: 1080, label: "Horizontal (YouTube, web)" },
  "9:16": { w: 1080, h: 1920, label: "Vertical (Reels, TikTok, Shorts, WhatsApp)" },
  "1:1": { w: 1080, h: 1080, label: "Cuadrado (Instagram, Facebook)" },
  "4:5": { w: 1080, h: 1350, label: "Retrato (feed de Instagram)" },
};

export const DEFAULT_BRAND = {
  name: "",
  primary: "#2F6BFF",
  secondary: "#0B1020",
  accent: "#7FFFB0",
  text: "#FFFFFF",
  font: "Poppins",
  logo: null,
  poweredBy: true, // "Powered by AxiomAI" seal at the end corner
};

const TEXT_STYLES = ["title", "subtitle", "lower-third", "bullets", "callout", "cta"];
const ANIMS = ["fade", "slide-up", "slide-left", "pop", "typewriter", "none"];
const TRANSITIONS = ["fade", "slideleft", "slideup", "circleopen", "wipeleft", "dissolve", "none"];

/**
 * Returns a complete, validated spec (defaults filled) or throws with a list of problems in Spanish.
 *
 * {
 *   title, destination?: "tiktok-ad" | "tiktok" | "reels" | "shorts" | "whatsapp" | "youtube" | "web",
 *   format: "16:9" | "9:16" | "1:1" | "4:5", fps: 30, lang: "es" | "en",
 *   brand: { primary, secondary, accent, text, font, logo, poweredBy },
 *   voice: { engine: "kokoro" | "none", voice: "ef_dora", speed: 1 },
 *   music: { src, volume: 0.18, duck: true } | null,
 *   captions: { enabled: true, style: "karaoke" | "block", position: "bottom" | "center" },
 *   scenes: [{
 *     voiceover: "texto que se dice",            // optional; sets the scene length
 *     duration: 4,                                // seconds; minimum when there is voiceover
 *     background: { type: "color" | "gradient" | "image" | "video", value | src, kenburns: true },
 *     layers: [
 *       { type: "text", style: "title", text, anim: "slide-up", start: 0.2, end: null, position: "center" },
 *       { type: "image", src, x, y, w, h (0..1 of the frame), anim: "pop", start, end, round: false },
 *       { type: "presenter", avatar: "public/avatars/axira", position: "right" | "left" | "full" | "circle-br" },
 *       { type: "talking", face: "persona.jpg" | "persona.mp4", position: "full" | "right" | "left" | "circle-br" }
 *     ],
 *     // background "generated": { type: "generated", prompt: "perro corriendo en la playa", image?: "inicio.jpg" }
 *     // → short animated clip from a video model (Wan 2.2) when a GPU worker is configured
 *     transition: "fade"
 *   }]
 * }
 */
export function normalizeSpec(input) {
  const errors = [];
  const s = typeof input === "string" ? JSON.parse(input) : structuredClone(input || {});
  const dest = DESTINATIONS[s.destination] ? s.destination : null;
  const format = FORMATS[s.format] ? s.format : dest ? DESTINATIONS[dest].format : "16:9";
  const out = {
    title: String(s.title || "Video"),
    destination: dest,
    format,
    w: FORMATS[format].w,
    h: FORMATS[format].h,
    fps: [24, 25, 30, 60].includes(s.fps) ? s.fps : 30,
    lang: s.lang === "en" ? "en" : "es",
    brand: { ...DEFAULT_BRAND, ...(s.brand || {}) },
    voice: { engine: "kokoro", voice: s.lang === "en" ? "af_heart" : "ef_dora", speed: 1, ...(s.voice || {}) },
    music: s.music && s.music.src ? { volume: 0.18, duck: true, ...s.music } : null,
    captions: { enabled: true, style: "karaoke", position: "bottom", ...(s.captions || {}) },
    scenes: [],
  };
  if (!Array.isArray(s.scenes) || !s.scenes.length) errors.push("El video necesita al menos una escena.");
  (s.scenes || []).forEach((sc, i) => {
    const n = i + 1;
    const bg = sc.background || { type: "color", value: out.brand.secondary };
    if (!["color", "gradient", "image", "video", "generated"].includes(bg.type)) errors.push(`Escena ${n}: fondo desconocido "${bg.type}".`);
    if (bg.type === "generated" && !String(bg.prompt || "").trim() && !bg.image) errors.push(`Escena ${n}: el fondo generado necesita "prompt" o "image".`);
    if ((bg.type === "image" || bg.type === "video") && !bg.src) errors.push(`Escena ${n}: el fondo ${bg.type} necesita "src".`);
    const layers = (sc.layers || []).map((l, j) => {
      if (l.type === "text") {
        if (!String(l.text || "").trim() && !(Array.isArray(l.items) && l.items.length)) errors.push(`Escena ${n}, capa ${j + 1}: texto vacío.`);
        return { style: TEXT_STYLES.includes(l.style) ? l.style : "title", anim: ANIMS.includes(l.anim) ? l.anim : "fade", start: 0.15, end: null, position: null, ...l };
      }
      if (l.type === "image") {
        if (!l.src) errors.push(`Escena ${n}, capa ${j + 1}: la imagen necesita "src".`);
        return { x: 0.5, y: 0.5, w: 0.4, h: null, anim: "pop", start: 0.2, end: null, round: false, ...l };
      }
      if (l.type === "presenter") return { avatar: "public/avatars/axira", position: "right", ...l };
      if (l.type === "talking") {
        // any person (photo or video with consent) speaking the scene's voiceover with lip sync
        if (!l.face) errors.push(`Escena ${n}, capa ${j + 1}: la persona que habla necesita "face" (foto o video).`);
        return { position: "full", ...l };
      }
      errors.push(`Escena ${n}, capa ${j + 1}: tipo de capa desconocido "${l.type}".`);
      return l;
    });
    const duration = Number(sc.duration) > 0 ? Number(sc.duration) : (sc.voiceover ? 0 : 4);
    out.scenes.push({
      id: sc.id || `s${n}`,
      voiceover: String(sc.voiceover || "").trim(),
      // recorded voice for this scene (the character's real or approved voice); the text is still needed for timing
      voiceFile: sc.voiceFile ? String(sc.voiceFile) : null,
      duration,
      background: { kenburns: bg.type === "image", ...bg },
      layers,
      transition: TRANSITIONS.includes(sc.transition) ? sc.transition : (i === 0 ? "none" : "fade"),
    });
  });
  if (out.scenes.filter(sc => sc.layers.some(l => l.type === "presenter" || l.type === "talking")).some(sc => !sc.voiceover)) errors.push("Una escena con presentador o persona hablando necesita voz (voiceover).");
  if (errors.length) { const e = new Error(errors.join(" ")); e.problems = errors; throw e; }
  return out;
}

/** Scene start times (s) on the final timeline; transitions overlap the end of the previous scene. */
export function timeline(scenes, transitionSec = 0.5) {
  let t = 0;
  return scenes.map((sc, i) => {
    const overlap = i > 0 && sc.transition !== "none" ? Math.min(transitionSec, sc.length / 3, scenes[i - 1].length / 3) : 0;
    t -= overlap;
    const start = t;
    t += sc.length;
    return { start, end: t, overlap };
  });
}
