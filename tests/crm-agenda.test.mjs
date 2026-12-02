import test from "node:test";
import assert from "node:assert/strict";
import { AGENDA, checkSlot, describeCheck, formatSlot, freeSlots, freeSlotsOnDay, localToUtc, localTimeString } from "../app/lib/crm/agenda.mjs";

// Lunes 1 de diciembre de 2026, 8:00 a. m. en Puerto Rico (12:00 UTC)
const NOW = new Date("2026-12-01T12:00:00Z");

test("hora de Puerto Rico a UTC", () => {
  assert.equal(localToUtc("2026-12-03", "10:30").toISOString(), "2026-12-03T14:30:00.000Z");
  assert.equal(localToUtc("2026-11-31", "10:00"), null);
  assert.equal(localToUtc("mañana", "10:00"), null);
});

test("horario libre dentro de horas laborables", () => {
  assert.deepEqual(checkSlot(localToUtc("2026-12-03", "10:00"), [], NOW), { ok: true });
});

test("rechaza fin de semana, fuera de hora, muy pronto y ocupado", () => {
  assert.equal(checkSlot(localToUtc("2026-12-05", "10:00"), [], NOW).reason, "fuera_de_horario"); // sábado
  assert.equal(checkSlot(localToUtc("2026-12-03", "17:00"), [], NOW).reason, "fuera_de_horario");
  assert.equal(checkSlot(localToUtc("2026-12-03", "10:15"), [], NOW).reason, "fuera_de_horario"); // no es múltiplo de 30
  assert.equal(checkSlot(localToUtc("2026-12-01", "09:00"), [], NOW).reason, "muy_pronto");
  const busy = [{ starts_at: "2026-12-03T14:00:00Z", ends_at: "2026-12-03T14:30:00Z" }];
  assert.equal(checkSlot(localToUtc("2026-12-03", "10:00"), busy, NOW).reason, "ocupado");
  assert.equal(checkSlot(localToUtc("2026-12-03", "10:30"), busy, NOW).ok, true);
});

test("ofrece alternativas cercanas cuando está ocupado", () => {
  const busy = [{ starts_at: "2026-12-03T14:00:00Z", ends_at: "2026-12-03T14:30:00Z" }];
  const r = describeCheck("2026-12-03", "10:00", busy, NOW);
  assert.equal(r.disponible, false);
  assert.equal(r.alternativas.length, 3);
  assert.ok(r.alternativas.every((a) => !(a.fecha === "2026-12-03" && a.hora === "10:00")));
  assert.ok(r.alternativas.some((a) => a.fecha === "2026-12-03"));
});

test("lista los horarios libres de un día", () => {
  const day = freeSlotsOnDay("2026-12-03", [], 16, NOW);
  assert.equal(day.length, 16);
  assert.equal(localTimeString(day[0]), "09:00");
  assert.equal(localTimeString(day.at(-1)), "16:30");
  assert.equal(freeSlotsOnDay("2026-12-06", [], 16, NOW).length, 0); // domingo
});

test("texto en español e inglés", () => {
  assert.equal(formatSlot(localToUtc("2026-12-03", "15:30")), "jueves 3 de diciembre, 3:30 p. m.");
  assert.equal(formatSlot(localToUtc("2026-12-03", "09:00"), "en"), "Thursday, December 3, 9:00 AM");
});

test("respeta el aviso mínimo", () => {
  const first = freeSlots(NOW, [], 1, NOW)[0];
  assert.ok(first.getTime() >= NOW.getTime() + AGENDA.minLeadMinutes * 60_000);
});
