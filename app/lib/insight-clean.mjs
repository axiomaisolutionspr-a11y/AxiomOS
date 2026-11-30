// Limpia lo que devuelven los Conversation Insights de Telnyx para nombre y negocio.
// A veces Telnyx contesta con una oración larga ("The caller's full name is Rolando. However…").
// Regla: devolver solo el dato corto, o null. Con null, la base conserva el dato que ya tenía
// (COALESCE en prospects), así un cliente real nunca pierde un nombre bueno por uno peor.

const UNKNOWN = /not provided|not specified|not mentioned|unknown|cannot be determined|no (?:se )?(?:proporcion|mencion|indic)|no determinado|desconocido/i;

const unquote = (v) => v.replace(/^["'“”«»\s]+|["'“”«»\s.]+$/g, "").trim();
/** ¿Parece una oración/explicación y no un dato? */
const looksLikeSentence = (v) =>
  v.length > 60 || /[.!?]\s|\b(however|sin embargo|but|pero|note|nota|seems|parece)\b|\(/i.test(v);

/** Nombre corto de quien llamó, o null si Telnyx no lo sabe con claridad. */
export function cleanCallerName(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  const m = v.match(
    /(?:caller'?s (?:full )?name is|caller name is|full name is|first name is|name is|se llama|nombre (?:completo )?(?:del (?:usuario|llamante|cliente) )?es)\s*:?\s*["'“]?([A-Za-zÀ-ÿ'’ -]{2,60}?)["'”]?(?=[.,;\n]|$| y | and |\s\()/i,
  );
  if (m?.[1]) {
    const name = unquote(m[1]);
    return name && !UNKNOWN.test(name) ? name : null;
  }
  if (UNKNOWN.test(v)) return null;
  if (looksLikeSentence(v)) return null;
  return unquote(v).slice(0, 120) || null;
}

/** Nombre corto del negocio, o null. Nunca devuelve AxiomAI (es nuestra empresa, no la del cliente). */
export function cleanCompany(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (/no (?:specific )?(?:company|business) name/i.test(v)) return null;
  const quoted = v.match(
    /(?:company or business name is|business name is|company name is|nombre de (?:la )?(?:empresa|compañía|negocio)(?: del usuario)? es)\s*:?\s*["'“]([^"'”]{2,80})["'”]/i,
  );
  const plain = v.match(
    /(?:company or business name is|business name is|company name is|nombre de (?:la )?(?:empresa|compañía|negocio)(?: del usuario)? es)\s*:?\s*([^"'”,.;\n(]{2,80})/i,
  );
  let out = quoted?.[1] ?? plain?.[1] ?? null;
  if (out) out = unquote(out);
  else if (UNKNOWN.test(v) || looksLikeSentence(v)) {
    // Párrafo sin patrón claro: rescatar solo lo que va antes de la explicación, si es corto.
    const head = unquote(v.split(/\s*[(.,;]|\s+(?:but|pero|however|sin embargo)\s/i)[0] ?? "");
    const words = head.split(/\s+/).filter(Boolean).length;
    const narrative = /^(the|this|el|la|los|las|un|una|user|caller|usuario|cliente)\b/i.test(head);
    out = head && words <= 6 && !narrative && !UNKNOWN.test(head) && !looksLikeSentence(head) ? head : null;
  } else out = unquote(v);
  if (!out || UNKNOWN.test(out) || /^axioma?\s*-?\s*ai(?: solutions)?$/i.test(out)) return null;
  return out.slice(0, 160);
}
