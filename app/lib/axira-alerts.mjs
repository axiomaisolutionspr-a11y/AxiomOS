// Avisos de Axira ("Avísame hablando"): decide QUÉ avisar. Función pura, se prueba sin navegador.
// Cada aviso tiene una clave estable para no repetirlo.

/**
 * @param {{ nowMs: number,
 *   appointments: { id: string, name: string, startsAt: string, kind: string }[],
 *   unread: { id: string, name: string, count: number, lastAt: string }[],
 *   followups: { id: string, name: string, dueAt: string, task: string }[],
 *   memory?: { id: string, text: string, remindAt: string | null }[] }} s
 * @returns {{ key: string, text: string }[]}
 */
export function dueAlerts(s, lang = "es") {
  const now = s.nowMs, out = [];
  const min = (iso) => Math.round((new Date(iso).getTime() - now) / 60_000);
  for (const a of s.appointments ?? []) {
    const m = min(a.startsAt);
    if (m >= 0 && m <= 15) out.push({ key: `cita:${a.id}`, text: lang === "en" ? `Heads up: your appointment with ${a.name} starts in ${m} minutes.` : `Ojo: tu cita con ${a.name} empieza en ${m === 0 ? "este momento" : `${m} minutos`}.` });
  }
  for (const u of s.unread ?? []) {
    if (!u.count) continue;
    out.push({ key: `msg:${u.id}:${u.lastAt}`, text: lang === "en" ? `${u.name} wrote to you and is waiting for an answer.` : `${u.name} te escribió y está esperando contestación.` });
  }
  for (const f of s.followups ?? []) {
    const m = min(f.dueAt);
    if (m <= 0 && m >= -60) out.push({ key: `seg:${f.id}:${f.dueAt}`, text: lang === "en" ? `It's time to follow up with ${f.name}: ${f.task}.` : `Es hora de darle seguimiento a ${f.name}: ${f.task}.` });
  }
  for (const r of s.memory ?? []) {
    if (!r.remindAt) continue;
    const m = min(r.remindAt);
    if (m <= 0 && m >= -60) out.push({ key: `mem:${r.id}`, text: lang === "en" ? `Reminder: ${r.text}.` : `Te recuerdo: ${r.text}.` });
  }
  return out.slice(0, 5);
}
