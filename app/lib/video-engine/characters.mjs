// AxiomAI Video Engine — characters (presenters) of the platform. Each one is an avatar folder in
// public/avatars/<id> built from an authorized video (tools/avatar-builder/auto_avatar.py) with its
// default voices. Use in a scene: { "type": "talking", "face": "<id>", "position": "full" }.
export const CHARACTERS = [
  { id: "axira", name: "Axira", folder: "public/avatars/axira", voice: { es: "ef_dora", en: "af_heart" }, gender: "f", shot: "5:6", note: "Asistente de AxiomAI (ejemplo)." },
  { id: "rolando", name: "Rolando", folder: "public/avatars/rolando", voice: { es: "em_alex", en: "am_michael" }, gender: "m", shot: "9:16", note: "Creado desde un video de celular el 1-dic-2026; la persona es Rolando Oquendo (CEO), que lo aprobó." },
];

export const characterById = (id) => CHARACTERS.find((c) => c.id === id) || null;
