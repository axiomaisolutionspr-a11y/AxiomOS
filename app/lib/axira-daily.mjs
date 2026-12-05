// Resumen diario de Axira para el dueño y recordatorios con hora, cuando el CRM está cerrado.
// Lo arma con lo que ya hay en la base; no le escribe a clientes. Funciones puras para probarlas.

const fmtTime = (iso) => new Date(iso).toLocaleTimeString("es-PR", { timeZone: "America/Puerto_Rico", hour: "numeric", minute: "2-digit" });
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Hora local de Puerto Rico (0-23). */
export const prHour = (now = new Date()) => Number(now.toLocaleString("en-US", { timeZone: "America/Puerto_Rico", hour: "numeric", hour12: false })) % 24;

/**
 * @param {{ dateLabel: string, appointments: {starts_at:string, contact_name:string, reason:string, status:string}[],
 *   followups: {name:string, follow_up_at:string, stage:string, overdue:boolean}[],
 *   waiting: {name:string, phone:string, last_at:string, message:string}[], memory: {text:string}[] }} d
 */
export function dailySummary(d) {
  const lines = [], html = [];
  const section = (title, items) => {
    lines.push("", title); html.push(`<h3 style="margin:18px 0 6px;color:#0a1d3a">${esc(title)}</h3>`);
    if (!items.length) { lines.push("  (nada)"); html.push(`<p style="color:#64748b">Nada pendiente.</p>`); return; }
    for (const i of items) lines.push(`  • ${i}`);
    html.push(`<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`);
  };
  section(`📅 Citas de hoy (${d.appointments.length})`, d.appointments.map((a) => `${fmtTime(a.starts_at)} — ${a.contact_name || "Sin nombre"}${a.reason ? ` · ${a.reason}` : ""}${a.status === "confirmada" ? " ✓ confirmada" : " · sin confirmar"}`));
  section(`💬 Clientes esperando contestación (${d.waiting.length})`, d.waiting.map((w) => `${w.name || w.phone}: «${String(w.message).slice(0, 120)}»`));
  section(`🔁 Seguimientos de hoy y atrasados (${d.followups.length})`, d.followups.map((f) => `${f.name} (${f.stage})${f.overdue ? " — ATRASADO" : ` — ${fmtTime(f.follow_up_at)}`}`));
  section(`🧠 Lo que me pediste recordar (${d.memory.length})`, d.memory.map((m) => m.text));
  const total = d.appointments.length + d.waiting.length + d.followups.length;
  const intro = total ? `Buenos días. Hoy tienes ${d.appointments.length} cita(s), ${d.waiting.length} cliente(s) esperando y ${d.followups.length} seguimiento(s).` : "Buenos días. Hoy no hay nada urgente en el CRM.";
  const subject = `Axira · Tu día ${d.dateLabel}: ${d.appointments.length} citas, ${d.waiting.length} esperando, ${d.followups.length} seguimientos`;
  const text = `${intro}\n${lines.join("\n")}\n\nAbre el CRM: https://axiomaisolutions.org/prospectos\n\nPowered by AxiomAI`;
  const body = `<div style="font-family:Arial,sans-serif;max-width:620px;color:#0f172a"><p style="font-size:16px">${esc(intro)}</p>${html.join("")}
<p style="margin-top:22px"><a href="https://axiomaisolutions.org/prospectos" style="background:#1464ed;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir el CRM</a></p>
<p style="color:#94a3b8;font-size:12px;margin-top:26px">Powered by AxiomAI</p></div>`;
  return { subject, text, html: body, total };
}

export function reminderEmail(items) {
  const list = items.map((i) => i.text);
  return {
    subject: list.length === 1 ? `Axira te recuerda: ${list[0].slice(0, 80)}` : `Axira te recuerda ${list.length} cosas`,
    text: `Te recuerdo:\n${list.map((l) => `• ${l}`).join("\n")}\n\nPowered by AxiomAI`,
    html: `<div style="font-family:Arial,sans-serif"><p>Te recuerdo:</p><ul>${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p style="color:#94a3b8;font-size:12px">Powered by AxiomAI</p></div>`,
  };
}
