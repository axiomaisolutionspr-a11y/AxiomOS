// AxiomAI Security Command Center — simulador de robots de patrulla.
// Sirve para probar misiones, batería y alarmas sin un robot físico.
// El contrato (RobotState / mensajes) es el mismo que mandaría un puente real
// (Spot SDK, Unitree SDK2 o ROS 2 Nav2) al adaptador `fromRobot`.

export class MissionError extends Error {}

/** Crea un robot simulado. */
export function createRobot({ id, name, dock, speed = 1.0, battery = 1, drainPerMeter = 0.0004, idleDrainPerSecond = 0.00002, chargePerSecond = 0.002 }) {
  return {
    id, name, kind: "robot", status: "idle", battery, speed,
    x: dock.x, y: dock.y, dock: { ...dock },
    mission: null, drainPerMeter, idleDrainPerSecond, chargePerSecond, odometer: 0,
  };
}

/** Valida y asigna una misión: lista de puntos { x, y, name, dwellSeconds }. */
export function assignMission(robot, { id, kind = "patrol", waypoints, loop = false }) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) throw new MissionError("La misión necesita al menos un punto");
  for (const w of waypoints) if (!Number.isFinite(w.x) || !Number.isFinite(w.y)) throw new MissionError("Punto inválido");
  if (robot.status === "charging" && robot.battery < 0.8) throw new MissionError("El robot está cargando");
  const total = pathLength(robot, waypoints);
  const needed = total * robot.drainPerMeter + 0.15; // 15 % de reserva para volver
  if (robot.battery < needed) throw new MissionError(`Batería insuficiente: tiene ${pct(robot.battery)}, necesita ${pct(needed)}`);
  robot.mission = { id, kind, waypoints: waypoints.map((w) => ({ dwellSeconds: 0, ...w })), loop, index: 0, dwellLeft: 0, startedAt: null };
  robot.status = kind === "respond" ? "responding" : "patrolling";
  return robot;
}

function pathLength(from, pts) {
  let len = 0, cx = from.x, cy = from.y;
  for (const p of pts) { len += Math.hypot(p.x - cx, p.y - cy); cx = p.x; cy = p.y; }
  return len;
}

const pct = (v) => `${Math.round(v * 100)} %`;

/**
 * Avanza la simulación `dt` segundos. Devuelve mensajes en el formato del adaptador `fromRobot`.
 * Reglas: con batería < 20 % aborta la misión y vuelve a la base; en la base carga.
 */
export function tick(robot, dt, nowIso) {
  const out = [];
  if (robot.status === "offline") return out;
  if (robot.status === "charging") {
    robot.battery = Math.min(1, robot.battery + robot.chargePerSecond * dt);
    if (robot.battery >= 1) robot.status = "idle";
    return out;
  }
  if (robot.status === "idle") {
    robot.battery = Math.max(0, robot.battery - robot.idleDrainPerSecond * dt);
    return out;
  }

  // Batería baja: abortar y volver a la base.
  if (robot.battery < 0.2 && robot.status !== "returning") {
    out.push({ robotId: robot.id, kind: "battery", battery: robot.battery, ts: nowIso });
    robot.mission = { id: "return", kind: "return", waypoints: [{ ...robot.dock, name: "Base" }], loop: false, index: 0, dwellLeft: 0 };
    robot.status = "returning";
  }

  let budget = dt;
  while (budget > 0 && robot.mission) {
    const m = robot.mission;
    if (m.dwellLeft > 0) { const used = Math.min(budget, m.dwellLeft); m.dwellLeft -= used; budget -= used; continue; }
    const target = m.waypoints[m.index];
    const dist = Math.hypot(target.x - robot.x, target.y - robot.y);
    const step = robot.speed * budget;
    if (step >= dist) {
      robot.x = target.x; robot.y = target.y;
      robot.battery = Math.max(0, robot.battery - dist * robot.drainPerMeter);
      robot.odometer += dist;
      budget -= dist / robot.speed;
      m.dwellLeft = target.dwellSeconds ?? 0;
      m.index += 1;
      if (m.index >= m.waypoints.length) {
        if (m.loop) m.index = 0;
        else {
          const wasReturn = m.kind === "return";
          robot.mission = null;
          if (wasReturn || (robot.x === robot.dock.x && robot.y === robot.dock.y)) robot.status = "charging";
          else robot.status = m.kind === "respond" ? "on_scene" : "idle";
          break;
        }
      }
    } else {
      robot.x += ((target.x - robot.x) / dist) * step;
      robot.y += ((target.y - robot.y) / dist) * step;
      robot.battery = Math.max(0, robot.battery - step * robot.drainPerMeter);
      robot.odometer += step;
      budget = 0;
    }
  }
  out.push({ robotId: robot.id, kind: "telemetry", battery: round(robot.battery), pose: { x: round(robot.x), y: round(robot.y) }, status: robot.status, ts: nowIso });
  return out;
}

const round = (v) => Math.round(v * 100) / 100;

/** Manda el robot a una zona (respuesta a incidente). Interrumpe la patrulla. */
export function respondTo(robot, zone, incidentId) {
  return assignMission(robot, { id: `respond-${incidentId}`, kind: "respond", waypoints: [{ x: zone.x, y: zone.y, name: zone.name }] });
}

/** Lo que un robot "vería" al llegar: alarma de persona con cierta confianza (solo para simulación). */
export function simulatedDetection(robot, { person, confidence = 0.9, ts, zoneId }) {
  return person ? { robotId: robot.id, kind: "alarm", detection: "person", confidence, pose: { x: robot.x, y: robot.y }, zoneId, ts } : null;
}
