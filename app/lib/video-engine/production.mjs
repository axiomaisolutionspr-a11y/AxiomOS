// AxiomAI Video Engine — production plan ("plan de producción"): a short idea turned into everything a video
// needs before anything is rendered. Pure functions (browser and Node), no I/O.
//
//   idea ─► brief (purpose, audience, tone, message, assumptions)
//        ─► bible (characters + wardrobe + voice, locations + light, palette, props, brand)   ← continuity lives here
//        ─► scenes (duration, location, characters, action, dialogue, framing, light, camera, graphics, audio)
//        ─► validatePlan()  : errors that block, warnings that need a look (continuity, timing, brand, voice)
//        ─► shotPrompt()    : one prompt per shot built ONLY from the bible, so the same person, clothes and place
//                             are described with the same words in every scene (continuity for the video models)
//        ─► gpuShots()      : the shots that need the GPU worker (talking avatar / generated b-roll), with prompts
//        ─► planToSpec()    : the render spec of app/lib/video-engine/spec.mjs (draft or final)
//        ─► planDocs()      : brief, guion, escenas, continuidad as Markdown for review
//
// The plan is written by the director (Claude, from the user's idea) following docs/video-engine/PRODUCCION.md.

import { FORMATS } from "./spec.mjs";

export const FRAMINGS = ["gran plano general", "plano general", "plano americano", "plano medio", "plano medio corto", "primer plano", "plano detalle", "plano sobre hombro"];
export const CAMERA = ["estática", "acercamiento lento", "alejamiento lento", "paneo", "travelling lateral", "seguimiento", "cámara en mano suave", "grúa"];
export const RENDER = ["avatar", "broll", "grafico", "compuesto"];
// avatar    = a character speaking on camera (GPU: LongCat-Video-Avatar; CPU draft: still + voice)
// broll     = environment/action shot without lip sync (GPU: image/text-to-video; CPU draft: image with camera move)
// grafico   = motion graphics on brand colors (CPU, final quality)
// compuesto = presenter cut out over a location plate (CPU, final quality when the presenter is real footage)
const ROLES = ["gancho", "problema", "solucion", "beneficio", "prueba", "oferta", "cta", "cierre", "transicion"];
const GRAPHICS = { titulo: "title", subtitulo: "subtitle", rotulo: "lower-third", vinetas: "bullets", destacado: "callout", cta: "cta" };
const WPS = { es: 2.6, en: 2.5 };
export const TRANS_S = 0.5; // crossfade length used by tools/video-engine/render-video.mjs // comfortable spoken words per second (Spanish ≈ 150–160 wpm)

const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

/** Words spoken in a scene (dialogue lines + narration). */
export function spokenText(scene) {
  return [...(scene.dialogue || []).map((d) => d.line), scene.narration || ""].filter(Boolean).join(" ").trim();
}

/** Minimum seconds a scene needs for its words, at a natural pace. */
export function minSeconds(scene, lang = "es") {
  const w = words(spokenText(scene));
  return w ? +(w / WPS[lang === "en" ? "en" : "es"] + 0.6).toFixed(1) : 0;
}

/**
 * Checks a plan. Returns { ok, errors, warnings, totalSeconds }. Errors block production; warnings are shown in
 * the review and must be answered or accepted by a person. Messages in Spanish (they go to the user).
 */
export function validatePlan(plan) {
  const errors = [], warnings = [];
  const p = plan || {};
  const lang = p.lang === "en" ? "en" : "es";
  if (!FORMATS[p.format]) errors.push(`Formato "${p.format}" desconocido (usa ${Object.keys(FORMATS).join(", ")}).`);
  const b = p.brief || {};
  for (const k of ["idea", "purpose", "audience", "tone", "key_message"]) if (!String(b[k] || "").trim()) errors.push(`Falta brief.${k}.`);
  if (!Array.isArray(b.assumptions)) warnings.push("El brief no lista supuestos: escribe cuáles tomaste (o una lista vacía).");
  if ((b.questions || []).length) warnings.push(`Preguntas abiertas para el usuario: ${b.questions.join(" | ")}`);

  const bible = p.bible || {};
  const chars = new Map((bible.characters || []).map((c) => [c.id, c]));
  const locs = new Map((bible.locations || []).map((l) => [l.id, l]));
  for (const c of chars.values()) {
    if (!c.look) errors.push(`Personaje ${c.id}: falta "look" (rasgos visibles que deben repetirse igual en cada escena).`);
    if (!c.wardrobe) errors.push(`Personaje ${c.id}: falta "wardrobe" (vestuario fijo para la continuidad).`);
    const v = c.voice || {};
    if (c.speaks !== false) {
      if (!v.source) errors.push(`Personaje ${c.id}: falta voice.source (grabada | azure | clonada | provisional).`);
      if (v.source === "provisional") warnings.push(`Personaje ${c.id}: voz provisional (no es su voz final). Sirve para revisar ritmo y guion, no para publicar.`);
      if (v.source === "clonada" && !v.consent) errors.push(`Personaje ${c.id}: voz clonada sin consentimiento registrado (voice.consent).`);
    }
    if (c.ref && !/^[a-z0-9-]+$/.test(c.ref)) warnings.push(`Personaje ${c.id}: "ref" debería ser el id de un personaje de la plataforma (p. ej. axira).`);
  }
  for (const l of locs.values()) {
    if (!["interior", "exterior"].includes(l.kind)) errors.push(`Ambiente ${l.id}: "kind" debe ser interior o exterior.`);
    if (!l.description) errors.push(`Ambiente ${l.id}: falta descripción.`);
    if (!l.light) warnings.push(`Ambiente ${l.id}: falta la luz (hora del día, dirección, temperatura); sin ella las escenas no casan.`);
  }
  const brand = bible.brand || {};
  if (brand.logo && !/^(public|assets)\//.test(brand.logo)) warnings.push("El logo debe venir del archivo oficial del repo (public/ o assets/), sin alterarlo.");
  if (brand.alter_logo) errors.push("El logo oficial no se altera: quita brand.alter_logo.");

  const scenes = p.scenes || [];
  if (!scenes.length) errors.push("El plan no tiene escenas.");
  let total = 0;
  const lastWardrobe = new Map();
  scenes.forEach((s, i) => {
    const n = `Escena ${i + 1}${s.id ? ` (${s.id})` : ""}`;
    if (!(Number(s.seconds) > 0)) errors.push(`${n}: falta "seconds".`);
    total += Number(s.seconds) || 0;
    if (s.role && !ROLES.includes(s.role)) warnings.push(`${n}: rol "${s.role}" no estándar.`);
    if (!RENDER.includes(s.render)) errors.push(`${n}: "render" debe ser ${RENDER.join(" | ")}.`);
    if (s.location && !locs.has(s.location)) errors.push(`${n}: ambiente "${s.location}" no está en la biblia.`);
    if (s.render !== "grafico" && !s.location) errors.push(`${n}: falta el ambiente (location).`);
    for (const c of s.characters || []) if (!chars.has(c)) errors.push(`${n}: personaje "${c}" no está en la biblia.`);
    for (const d of s.dialogue || []) {
      if (!chars.has(d.who)) errors.push(`${n}: habla "${d.who}", que no está en la biblia.`);
      else if (!(s.characters || []).includes(d.who) && s.render !== "broll") warnings.push(`${n}: habla ${d.who} pero no aparece en cuadro (¿voz en off? márcalo en narration).`);
    }
    if (s.render === "avatar" && !(s.dialogue || []).length) errors.push(`${n}: un plano de avatar necesita diálogo (la boca se sincroniza con esa voz).`);
    if (s.render === "avatar" && (s.dialogue || []).map((d) => d.who).filter((v, k, a) => a.indexOf(v) === k).length > 1) warnings.push(`${n}: dos personas hablando en un solo plano de avatar; divídelo en plano/contraplano.`);
    const shot = s.shot || {};
    if (!FRAMINGS.includes(shot.framing)) errors.push(`${n}: encuadre "${shot.framing}" desconocido (${FRAMINGS.join(", ")}).`);
    if (!CAMERA.includes(shot.camera)) errors.push(`${n}: movimiento de cámara "${shot.camera}" desconocido (${CAMERA.join(", ")}).`);
    if (s.render === "avatar" && ["gran plano general", "plano general"].includes(shot.framing)) warnings.push(`${n}: en plano general la boca se ve muy pequeña; la sincronía no se puede juzgar ni corregir bien.`);
    const need = minSeconds(s, lang);
    if (need && Number(s.seconds) < need) warnings.push(`${n}: ${words(spokenText(s))} palabras en ${s.seconds} s; a ritmo natural necesita ≈ ${need} s.`);
    if (Number(s.seconds) > 12 && s.render !== "grafico") warnings.push(`${n}: ${s.seconds} s en un solo plano; los modelos de video derivan en planos largos (mejor ≤ 10 s, cortar a otro encuadre).`);
    // continuity: a character keeps the bible's wardrobe unless the scene says why it changed
    for (const c of s.characters || []) {
      const w = (s.wardrobe_change || {})[c];
      if (w && !s.wardrobe_reason) errors.push(`${n}: ${c} cambia de ropa sin "wardrobe_reason".`);
      lastWardrobe.set(c, w || lastWardrobe.get(c) || chars.get(c)?.wardrobe);
    }
    for (const g of s.graphics || []) if (!GRAPHICS[g.type] && g.type !== "logo") errors.push(`${n}: gráfico "${g.type}" desconocido (${[...Object.keys(GRAPHICS), "logo"].join(", ")}).`);
  });
  if (scenes.length) {
    const first = scenes[0];
    if (Number(first.seconds) > 4 && first.role !== "gancho") warnings.push("No hay gancho en los primeros 3–4 s.");
    const last = scenes[scenes.length - 1];
    if (!["cta", "cierre"].includes(last.role)) warnings.push("La última escena no es llamada a la acción ni cierre.");
  }
  const target = Number(p.target_seconds) || 0;
  if (target && Math.abs(total - target) > Math.max(3, target * 0.15)) warnings.push(`Duración ${total.toFixed(1)} s frente a ${target} s pedidos.`);
  return { ok: !errors.length, errors, warnings, totalSeconds: +total.toFixed(1) };
}

/**
 * Prompt for one shot, built from the bible only (same words for the same person, clothes and place in every
 * shot) + the scene's own action, framing, light and camera. Spanish words for the review, English for the models.
 */
export function shotPrompt(plan, scene) {
  const bible = plan.bible || {};
  const loc = (bible.locations || []).find((l) => l.id === scene.location);
  const who = (scene.characters || []).map((id) => (bible.characters || []).find((c) => c.id === id)).filter(Boolean);
  const people = who.map((c) => `${c.look_en || c.look}, wearing ${c.wardrobe_en || c.wardrobe}`).join("; ");
  const parts = [
    people,
    scene.action_en || scene.action,
    loc ? `in ${loc.prompt_en || loc.description}` : "",
    loc?.light_en || loc?.light ? `lighting: ${loc.light_en || loc.light}` : "",
    scene.shot ? `${CAMERA_EN[scene.shot.camera] || scene.shot.camera}, ${FRAMING_EN[scene.shot.framing] || scene.shot.framing}` : "",
    // palette as words only: hex codes mean nothing to a video model and can show up as text
    (bible.palette || []).length ? `color palette ${bible.palette.map((c) => c.replace(/#[0-9a-f]{3,8}/gi, "").trim()).join(", ")}` : "",
    bible.style_en || "photorealistic, natural skin texture, cinematic but realistic, no text, no logos",
  ];
  if (scene.render === "avatar") parts.push("natural speech: jaw opens on open vowels and nearly closes on i and u, lips close on p b m, brief smile only at greeting and goodbye, small head nods on stressed words, relaxed shoulders, occasional open-palm gestures, natural blinking");
  return parts.filter(Boolean).join(". ").replace(/\.\./g, ".");
}
const FRAMING_EN = { "gran plano general": "extreme wide shot", "plano general": "wide shot, full body", "plano americano": "medium-long shot from the knees up", "plano medio": "medium shot from the waist up", "plano medio corto": "medium close-up from the chest up", "primer plano": "close-up on the face", "plano detalle": "detail insert shot", "plano sobre hombro": "over-the-shoulder shot" };
const CAMERA_EN = { "estática": "static camera on tripod", "acercamiento lento": "slow push-in", "alejamiento lento": "slow pull-back", "paneo": "slow pan", "travelling lateral": "lateral tracking shot", "seguimiento": "camera follows the subject", "cámara en mano suave": "subtle handheld camera", "grúa": "slow crane move" };

/** Shots that need the GPU worker, with what each one needs. Graphics and composites are done on CPU. */
export function gpuShots(plan) {
  return (plan.scenes || []).filter((s) => s.render === "avatar" || s.render === "broll").map((s) => {
    const speaker = s.render === "avatar" ? (s.dialogue || [])[0]?.who : null;
    const ch = speaker ? (plan.bible.characters || []).find((c) => c.id === speaker) : null;
    return {
      scene: s.id, kind: s.render === "avatar" ? "avatar" : "broll", seconds: Number(s.seconds),
      engine: s.render === "avatar" ? "longcat-avatar-1.6" : "longcat-video i2v",
      reference_image: s.reference_image || ch?.reference_image || (plan.bible.locations || []).find((l) => l.id === s.location)?.image || null,
      voice: speaker ? { who: speaker, file: (s.dialogue || [])[0]?.audio || null, source: ch?.voice?.source || null } : null,
      prompt: shotPrompt(plan, s),
    };
  });
}

/**
 * Render spec for app/lib/video-engine/spec.mjs. assets = { locations: {id: imagePath}, shots: {sceneId: videoPath},
 * voices: {sceneId: wavPath}, refs: {characterId: imagePath}, music: path }. With no rendered shot a scene falls back to its location image with a
 * camera move (draft), so the whole video can be reviewed before any GPU is paid for.
 */
export function planToSpec(plan, assets = {}) {
  const bible = plan.bible || {};
  const brand = bible.brand || {};
  const scenes = (plan.scenes || []).map((s, i) => {
    const shot = assets.shots?.[s.id];
    const locImg = assets.locations?.[s.location];
    const speaker = (s.dialogue || [])[0]?.who;
    const ch = (bible.characters || []).find((c) => c.id === speaker);
    // draft of an avatar shot with no GPU render yet: the character's approved reference photo with a slow camera
    // move (same face and clothes as the final shot), never an older avatar that would break continuity
    const refImg = !shot && s.render === "avatar" ? assets.refs?.[speaker] : null;
    const background = shot ? { type: "video", src: shot }
      : refImg ? { type: "image", src: refImg, kenburns: true, blur: 0 }
      : s.render === "grafico" || !locImg ? { type: "gradient", colors: s.colors || [brand.secondary || "#0B1020", brand.primary || "#2F6BFF"] }
      // a provisional still always drifts slowly: a locked-off camera on a real scene still shows life, a still
      // image does not, and the review would flag it as frozen (draft pr-004: 23.2–26.2 s)
      : { type: "image", src: locImg, kenburns: s.shot?.camera !== "estática" || !!assets.provisional?.includes(s.location), blur: s.render === "compuesto" ? 0 : undefined };
    const layers = [];
    // CPU talking avatar only when the plan asks for it (draft_avatar: "cpu") and the character has a platform avatar
    if (!shot && !refImg && plan.draft_avatar === "cpu" && (s.render === "avatar" || s.render === "compuesto") && ch?.ref) layers.push({ type: "talking", face: ch.ref, position: s.render === "avatar" ? "full" : (s.presenter_position || "right") });
    for (const g of s.graphics || []) {
      if (g.type === "logo") { layers.push({ type: "image", src: brand.logo, x: g.x ?? 0.5, y: g.y ?? 0.5, w: g.w ?? 0.4, anim: "pop", start: g.start ?? 0.2 }); continue; }
      layers.push({ type: "text", style: GRAPHICS[g.type], text: g.text, items: g.items, anim: g.anim || "slide-up", start: g.start ?? 0.2, position: g.position || null });
    }
    // plan seconds are what the viewer sees of each scene; a crossfade overlaps the previous scene by TRANS_S, so the
    // scene is rendered that much longer and the total matches the plan (draft pr-004: 33 s planned → 30.7 s rendered)
    const transition = s.transition || (i ? "fade" : "none");
    const overlap = i && transition !== "none" ? TRANS_S : 0;
    return { id: s.id || `s${i + 1}`, voiceover: spokenText(s), voiceFile: assets.voices?.[s.id] || (s.dialogue || [])[0]?.audio || undefined, duration: Number(s.seconds) + overlap, background, layers, transition };
  });
  const voiceChar = (bible.characters || []).find((c) => c.speaks !== false && c.voice);
  return {
    title: plan.title, format: plan.format, destination: plan.destination || undefined, lang: plan.lang || "es", fps: plan.fps || 30,
    brand: { primary: brand.primary, secondary: brand.secondary, accent: brand.accent, font: brand.font, logo: brand.logo || null, poweredBy: brand.powered_by !== false },
    voice: voiceChar?.voice?.tts ? { engine: "kokoro", voice: voiceChar.voice.tts } : undefined,
    music: assets.music ? { src: assets.music, volume: plan.music?.volume ?? 0.15, duck: true } : null,
    captions: { enabled: plan.captions !== false, style: "karaoke", position: "bottom" },
    scenes,
  };
}

/** Review documents (Markdown, Spanish). */
export function planDocs(plan) {
  const b = plan.brief || {}, bible = plan.bible || {};
  const v = validatePlan(plan);
  const brief = [`# ${plan.title}`, "", `**Idea:** ${b.idea}`, `**Propósito:** ${b.purpose}`, `**Audiencia:** ${b.audience}`, `**Tono:** ${b.tone}`,
    `**Mensaje principal:** ${b.key_message}`, b.cta ? `**Llamada a la acción:** ${b.cta}` : "", `**Formato:** ${plan.format}${plan.destination ? ` · ${plan.destination}` : ""} · ${v.totalSeconds} s (objetivo ${plan.target_seconds || "—"} s)`,
    "", "## Supuestos", ...(b.assumptions || []).map((a) => `- ${a}`), ...((b.questions || []).length ? ["", "## Preguntas abiertas", ...b.questions.map((q) => `- ${q}`)] : [])].filter((x) => x !== "").join("\n");
  const guion = [`# Guion — ${plan.title}`, "", ...(plan.scenes || []).flatMap((s, i) => [
    `## ${i + 1}. ${s.title || s.id} (${s.seconds} s)`, `*${s.action}*`, "",
    ...(s.dialogue || []).map((d) => `**${(bible.characters || []).find((c) => c.id === d.who)?.name || d.who}**${d.emotion ? ` (${d.emotion})` : ""}: ${d.line}`),
    s.narration ? `**Narración:** ${s.narration}` : "", ""])].join("\n");
  const esc = [`# Escenas y planos — ${plan.title}`, "", "| # | s | Ambiente | Personajes | Encuadre | Cámara | Render | Gráficos | Audio |", "|---|---|---|---|---|---|---|---|---|",
    ...(plan.scenes || []).map((s, i) => `| ${i + 1} | ${s.seconds} | ${(bible.locations || []).find((l) => l.id === s.location)?.name || "—"} | ${(s.characters || []).join(", ") || "—"} | ${s.shot?.framing} | ${s.shot?.camera} | ${s.render} | ${(s.graphics || []).map((g) => g.text || g.type).join(" · ") || "—"} | ${[s.audio?.music, ...(s.audio?.sfx || [])].filter(Boolean).join(", ") || "—"} |`),
    "", "## Luz por escena", ...(plan.scenes || []).map((s, i) => `- ${i + 1}: ${s.lighting || (bible.locations || []).find((l) => l.id === s.location)?.light || "—"}`),
    "", "## Prompts por plano (generados desde la biblia)", ...(plan.scenes || []).filter((s) => s.render !== "grafico").map((s) => `- **${s.id}**: ${shotPrompt(plan, s)}`)].join("\n");
  const cont = ["# Biblia de continuidad", "", "## Personajes", ...(bible.characters || []).map((c) => `- **${c.name}** (${c.id}${c.ref ? `, personaje ${c.ref}` : ""}): ${c.look}. Vestuario: ${c.wardrobe}. Voz: ${c.voice?.source || "—"}${c.voice?.notes ? ` (${c.voice.notes})` : ""}.`),
    "", "## Ambientes", ...(bible.locations || []).map((l) => `- **${l.name}** (${l.kind}): ${l.description}. Luz: ${l.light || "—"}.`),
    "", "## Paleta y marca", `- Colores: ${(bible.palette || []).join(", ") || "—"}`, `- Logo: ${bible.brand?.logo || "—"} (oficial, sin alterar)`, `- Sello Powered by AxiomAI: ${bible.brand?.powered_by === false ? "no" : "sí"}`,
    ...((bible.props || []).length ? ["", "## Objetos", ...bible.props.map((x) => `- ${x}`)] : []),
    "", "## Revisión del plan", ...(v.errors.length ? ["**Errores:**", ...v.errors.map((e) => `- ${e}`)] : ["Sin errores."]), ...(v.warnings.length ? ["", "**Avisos:**", ...v.warnings.map((w) => `- ${w}`)] : [])].join("\n");
  return { "01_brief.md": brief, "02_guion.md": guion, "03_escenas.md": esc, "04_continuidad.md": cont };
}
