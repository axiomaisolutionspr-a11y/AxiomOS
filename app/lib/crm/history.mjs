// Historial visible en la ficha del prospecto: cada cosa que hace el equipo o Axira queda anotada con fecha.
const fmt = new Intl.DateTimeFormat("es-PR", { timeZone: "America/Puerto_Rico", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** «[6 dic, 3:30 p. m.] Axira: Etapa cambiada a Interesado.» */
export function historyLine(text, now = new Date(), who = "") {
  const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return `[${fmt.format(now)}] ${who ? `${who}: ` : ""}${t}`;
}
