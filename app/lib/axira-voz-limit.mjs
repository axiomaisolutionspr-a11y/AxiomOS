// Límite de uso de /api/axira/voz: la ruta es pública y la voz clonada se cobra por letra.
// 1) Solo desde nuestras páginas (mismo origen). 2) Tope por IP: peticiones y letras por ventana.
// 3) Largo máximo del texto. Memoria por instancia (en Vercel cada instancia lleva su cuenta: tope aproximado,
//    suficiente para frenar abuso; el gasto real queda acotado por el tope de letras).

export const VOZ_LIMITS = { windowMs: 10 * 60 * 1000, maxRequests: 40, maxChars: 6000, maxText: 400 };

/** ¿La petición viene de una página nuestra? Compara Origin (o Referer) con el Host de la petición. */
export function sameOrigin(headers, extraHosts = []) {
  const host = (headers.get("x-forwarded-host") || headers.get("host") || "").toLowerCase();
  const from = headers.get("origin") || headers.get("referer") || "";
  if (!host || !from) return false;
  let h;
  try { h = new URL(from).host.toLowerCase(); } catch { return false; }
  return h === host || extraHosts.map(x => x.toLowerCase()).includes(h);
}

/** IP del visitante (Vercel pone x-forwarded-for; se toma la primera). */
export function clientIp(headers) {
  return (headers.get("x-forwarded-for") || "").split(",")[0].trim() || headers.get("x-real-ip") || "desconocida";
}

/** Crea un contador. take(ip, chars, now) → { ok, retryAfter } y anota el uso si cabe. */
export function createLimiter(limits = VOZ_LIMITS) {
  const seen = new Map();
  return {
    take(ip, chars, now = Date.now()) {
      if (seen.size > 5000) for (const [k, v] of seen) if (now - v.start > limits.windowMs) seen.delete(k);
      let e = seen.get(ip);
      if (!e || now - e.start > limits.windowMs) { e = { start: now, req: 0, chars: 0 }; seen.set(ip, e); }
      if (e.req + 1 > limits.maxRequests || e.chars + chars > limits.maxChars) {
        return { ok: false, retryAfter: Math.ceil((e.start + limits.windowMs - now) / 1000) };
      }
      e.req += 1; e.chars += chars;
      return { ok: true, retryAfter: 0 };
    },
  };
}
