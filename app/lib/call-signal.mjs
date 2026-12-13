// ¿La llamada tuvo conversación de verdad? Las llamadas donde la persona colgó al saludo de Axira
// (o no habló) no son mensajes nuevos: no deben contar como «sin revisar» ni como «lo que necesita».
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const EMPTY = [
  /^no hay (nada|informacion|suficiente informacion)\b.*\bresumir/,
  /^no hubo (una )?llamada\b/,
  /\bno hablo ni expreso\b/,
  /\bsolo (incluye|muestra|proporciona|contiene) (el|un) (saludo|mensaje de bienvenida)\b/,
  /\bsolo (inicio|ha dado la bienvenida)\b.*\bno se (proporciono|discutio)\b/,
  // Llamadas de seguimiento que hizo Axira y nadie contestó o colgaron enseguida.
  /\bno hubo respuesta del (interlocutor|prospecto|cliente)\b/,
  /\bla conversacion termino inmediatamente\b/,
];
/** true si la llamada no tuvo conversación (solo el saludo, silencio o cuelgue inmediato). */
export function isEmptyCall(summary) {
  const t = norm(summary);
  if (!t) return true;
  return EMPTY.some((re) => re.test(t));
}
