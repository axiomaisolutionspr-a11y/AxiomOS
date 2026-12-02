import { createHash } from "node:crypto";
/** Clave privada del calendario de citas, derivada del PIN del CRM. */
export function agendaFeedKey(pin: string) {
  return createHash("sha256").update(`axiomos-agenda-feed:${pin}`).digest("hex").slice(0, 40);
}
