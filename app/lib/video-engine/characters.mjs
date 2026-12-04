// AxiomAI Video Engine — characters (presenters) of the platform. Each one is an avatar folder in
// public/avatars/<id> built from an authorized video (tools/avatar-builder/auto_avatar.py) with its
// default voices (and, optionally, a cloned voice and a real source video for the neural mode). Use in a scene: { "type": "talking", "face": "<id>", "position": "full" }.
export const CHARACTERS = [
  { id: "axira", name: "Axira", folder: "public/avatars/axira", voice: { es: "ef_dora", en: "af_heart" }, gender: "f", shot: "9:20", neural: { video: "assets/characters/axira/frontal.mp4", retouch: 0,
      // body = authorized frontal frame animated with LivePortrait (head, blinks); see docs/avatar-engine/FACIAL_ANIMATION.md
      behavior: { head: 0.3, blinks: 0 },
      // body as long as the voice, from her own motion (motion graph + planned blinks/brows); AXIOM_LONG_BODY=1 to enable on CPU
      longBody: { source: "assets/characters/axira/frontal_fuente_v4.jpg", motion: "assets/characters/axira/movimiento_v4.pkl" },
      // sharpness/seam judged against her own source video (a generated face is smoother than a phone recording)
      qaRef: "docs/avatar-engine/evidence/auditoria_axira_real_video_nuevo.json" }, note: "Asistente de AxiomAI (ejemplo)." },
  { id: "rolando", name: "Rolando", folder: "public/avatars/rolando", voice: { es: "em_alex", en: "am_michael" }, gender: "m", shot: "9:16",
    // neural mode (when the open models are installed): his cloned voice + MuseTalk mouth over his real video
    clone: "assets/characters/rolando/voz.wav", neural: { video: "assets/characters/rolando/fuente.mp4", retouch: 1.0,
      // real recordings used for sharp mouths and real blinks (private, outside git): see docs/avatar-engine/SETUP_GUIDE.md
      library: ["assets/characters/rolando/fuente.mp4", "~/axiomai-studio/biblioteca/rolando/*.mp4"] }, note: "Creado desde un video de celular el 1-dic-2026; la persona es Rolando Oquendo (CEO), que lo aprobó." },
];

export const characterById = (id) => CHARACTERS.find((c) => c.id === id) || null;
