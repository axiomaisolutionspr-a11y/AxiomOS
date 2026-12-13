// Aviso por correo al equipo cuando Axira agenda una cita. Usa la misma configuración que las
// alertas de llamadas (EMAIL_ENABLED, RESEND_API_KEY, EMAIL_ALERT_FROM, EMAIL_ALERT_TO).
// Nunca bloquea la respuesta al cliente: cualquier error solo se registra.

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]!));

export async function sendAppointmentAlert(a: { texto: string; nombre: string; telefono?: string; correo?: string; empresa?: string; motivo?: string; canal: string }) {
  try {
    if (String(process.env.EMAIL_ENABLED || "").toLowerCase() !== "true") { console.log("APPOINTMENT_ALERT_SKIPPED EMAIL_DISABLED"); return { sent: false, reason: "EMAIL_DISABLED" }; }
    const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_ALERT_FROM, to = process.env.EMAIL_ALERT_TO;
    if (!key || !from || !to) { console.log("APPOINTMENT_ALERT_SKIPPED EMAIL_NOT_CONFIGURED"); return { sent: false, reason: "EMAIL_NOT_CONFIGURED" }; }
    const lines = [
      `Cuándo: ${a.texto} (hora de Puerto Rico)`,
      `Cliente: ${a.nombre}${a.empresa ? ` · ${a.empresa}` : ""}`,
      `Teléfono: ${a.telefono || "—"}`,
      `Correo: ${a.correo || "—"}`,
      `Motivo: ${a.motivo || "Demo"}`,
      `Canal: ${a.canal}`,
      "",
      "Recuerda enviarle el enlace del demo. Ver la agenda: https://axiomaisolutions.org/prospectos/agenda",
    ];
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5"><h2 style="margin:0 0 8px">📅 Axira agendó una cita</h2>${lines.filter(Boolean).map((l) => `<p style="margin:4px 0">${esc(l)}</p>`).join("")}</div>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: `📅 Nueva cita: ${a.nombre} · ${a.texto}`, text: lines.join("\n"), html }),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { id?: string };
      console.log("APPOINTMENT_ALERT_SENT", body.id || "");
    } else {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      console.error("APPOINTMENT_ALERT_REJECTED", res.status, detail);
    }
    return { sent: res.ok };
  } catch (error) {
    console.error("APPOINTMENT_ALERT_FAILED", error instanceof Error ? error.message : error);
    return { sent: false, reason: "ERROR" };
  }
}
