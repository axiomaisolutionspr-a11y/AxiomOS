// Prueba la migración del Security Command Center en PGlite (Postgres en memoria).
// No toca Neon ni ninguna base real.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const sql = await readFile(new URL("../database/migrations/20261207_security_command_center.sql", import.meta.url), "utf8");

async function freshDb() {
  const db = new PGlite();
  await db.exec(sql);
  await db.exec(`
    INSERT INTO axiomos_security.sites (id, tenant_id, name) VALUES ('s1', 'axiomai', 'Demo');
    INSERT INTO axiomos_security.zones (id, site_id, name, restricted) VALUES ('dock', 's1', 'Muelle', true);
    INSERT INTO axiomos_security.devices (id, site_id, zone_id, kind, name) VALUES ('door-dock', 's1', 'dock', 'door', 'Puerta Muelle');
  `);
  return db;
}

test("la migración se puede aplicar dos veces sin errores", async () => {
  const db = await freshDb();
  await db.exec(sql);
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'axiomos_security'`);
  assert.equal(rows[0].n, 12);
});

test("restricciones: severidad, tipo de equipo y zona existente", async () => {
  const db = await freshDb();
  await assert.rejects(db.query(`INSERT INTO axiomos_security.events (id, site_id, source, type, severity, occurred_at) VALUES ('e', 's1', 'access', 'door_forced', 9, now())`));
  await assert.rejects(db.query(`INSERT INTO axiomos_security.devices (id, site_id, kind, name) VALUES ('x', 's1', 'tostadora', 'X')`));
  await assert.rejects(db.query(`INSERT INTO axiomos_security.devices (id, site_id, zone_id, kind, name) VALUES ('y', 's1', 'no-existe', 'camera', 'Y')`));
});

test("incidente: cerrar exige nota y la bitácora no se puede editar ni borrar", async () => {
  const db = await freshDb();
  await db.exec(`
    INSERT INTO axiomos_security.events (id, site_id, zone_id, device_id, source, type, severity, occurred_at)
      VALUES ('e1', 's1', 'dock', 'door-dock', 'access', 'door_forced', 2, '2026-12-08T03:00:00Z');
    INSERT INTO axiomos_security.incidents (id, site_id, zone_id, priority, title, rule_id, opened_at, ack_due_at)
      VALUES ('INC-0001', 's1', 'dock', 'P2', 'Posible entrada forzada', 'breach', '2026-12-08T03:00:00Z', '2026-12-08T03:03:00Z');
    INSERT INTO axiomos_security.incident_events VALUES ('INC-0001', 'e1');
    INSERT INTO axiomos_security.incident_timeline (incident_id, at, kind, actor, text) VALUES ('INC-0001', now(), 'opened', 'sistema', 'Abierto');
  `);
  await assert.rejects(db.query(`UPDATE axiomos_security.incidents SET status = 'resolved', closed_at = now() WHERE id = 'INC-0001'`));
  await db.query(`UPDATE axiomos_security.incidents SET status = 'resolved', closed_at = now(), close_reason = 'Verificado por el guardia' WHERE id = 'INC-0001'`);
  await assert.rejects(db.query(`UPDATE axiomos_security.incident_timeline SET text = 'cambiado'`), /solo de agregar/);
  await assert.rejects(db.query(`DELETE FROM axiomos_security.incident_timeline`), /solo de agregar/);
  const { rows } = await db.query(`
    SELECT i.status, count(ie.event_id)::int AS events FROM axiomos_security.incidents i
    JOIN axiomos_security.incident_events ie ON ie.incident_id = i.id GROUP BY i.status`);
  assert.deepEqual(rows, [{ status: "resolved", events: 1 }]);
});
