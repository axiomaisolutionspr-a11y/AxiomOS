# Arquitectura

```
 Cámaras ONVIF / Frigate ─┐
 Control de acceso ───────┤   adaptadores        motor de incidentes          pantalla / Axira / CRM
 Sensores y pánico ───────┼─► (adapters.mjs) ─► (engine.mjs)            ─►   /seguridad
 Robots (puente) ─────────┤   SecurityEvent      correlación → incidente      mensajes, reporte de turno
 Guardias (QR/NFC) ───────┘                      SLA, despacho, rondas        (fase 4: WhatsApp/llamada)
                                                        │
                                                        ▼
                                          Neon: esquema axiomos_security (propuesto)
```

## SecurityEvent: formato único de evento

`{ id, ts, source, deviceId, siteId, zoneId, type, severity 1–5, label, confidence 0–1, media, extra, raw }`

- `raw` guarda el mensaje original del fabricante, para auditoría.
- Los equipos fijos toman la zona del registro de equipos. Los robots mandan la zona donde están.
- Tipos: `panic`, `smoke`, `door_forced`, `glass_break`, `person_detected`, `vehicle_detected`, `motion`, `door_held`, `access_denied`, `access_granted`, `tamper`, `device_offline`, `robot_alarm`, `robot_low_battery`, `robot_telemetry`, `checkpoint_scan`, `checkpoint_missed`.

## Reglas de correlación

Usan una ventana de 120 s por zona. Gana la primera regla que coincide.

| Regla | Prioridad |
|---|---|
| Pánico · humo | P1 |
| Puerta forzada o cristal roto **+** persona en la misma zona | P1 (intrusión confirmada) |
| Puerta forzada o cristal roto, solos | P2 |
| Manipulación de equipo | P2 |
| Persona en zona restringida fuera de horario | P2 |
| 3 accesos denegados en la misma puerta | P3 |
| Movimiento fuera de horario · alarma de robot · puerta abierta · ronda incompleta | P3 |
| Equipo desconectado · batería baja de robot | P4 |

- Un evento nuevo en una zona con incidente abierto se suma a ese incidente. Si trae una prioridad más alta, el incidente sube y se acorta su plazo de reconocimiento.
- Los duplicados (mismo equipo y tipo en menos de 60 s) se descartan, excepto accesos y marcas de ronda.

## Ciclo de vida del incidente

`open → acknowledged → dispatched → on_scene → resolved`. Se puede cerrar como `false_alarm` desde `open`, `acknowledged` o `dispatched`.

- Cerrar exige una nota. Despachar exige un recurso.
- La bitácora en la base de datos solo admite agregar: un trigger impide editar o borrar.
- Plazo para reconocer: P1 60 s · P2 3 min · P3 10 min · P4 30 min.

## Despacho

- Se recomienda el recurso con menor tiempo estimado de llegada.
- Un robot cuenta solo si está libre o patrullando y tiene ≥ 25 % de batería.
- En P1 se prefiere un guardia humano: el robot recibe una penalización de 120 s, porque observa pero no interviene.

## Contrato de robot (neutral)

El puente de cada fabricante (Spot gRPC/Orbit, Unitree DDS, ROS 2 Nav2) traduce a:

- **Telemetría:** `{ robotId, kind: "telemetry", pose{x,y}, battery 0–1, status, ts }`
- **Alarma:** `{ robotId, kind: "alarm", detection, confidence, pose, zoneId, snapshotUrl, ts }`
- **Batería:** `{ robotId, kind: "battery", battery, ts }`. Solo genera evento por debajo de 20 %.
- **Misión:** `{ id, kind: patrol|respond|inspect|return, waypoints[{x,y,name,dwellSeconds}], loop }`. Se rechaza si no alcanza la batería (recorrido + 15 % de reserva).

La versión completa propuesta, con `schema_version`, `correlation_id`, streams y salud, está en [investigacion-robots.md](investigacion-robots.md).
