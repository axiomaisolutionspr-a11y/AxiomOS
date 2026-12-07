# AxiomAI Security Command Center

Plataforma de seguridad empresarial de AxiomAI Solutions. Integra Axira, AxiomOS CRM, robots, videovigilancia, sensores, gestión de guardias y automatización de edificios.

- **Estado (7-dic-2026):** fase 1, prototipo funcional con datos simulados. **No está en producción.**
- **Rama:** `claude/security-command-center`.
- **Demo:** `/seguridad`, con datos ficticios y marcada `noindex`.

| Documento | Contenido |
|---|---|
| [inventario-y-plan.md](inventario-y-plan.md) | Herramientas disponibles y plan por fases |
| [arquitectura.md](arquitectura.md) | Cómo está hecho, contrato de eventos y de robots |
| [investigacion-integraciones.md](investigacion-integraciones.md) | Cámaras, acceso, guardias, edificios, cumplimiento |
| [investigacion-robots.md](investigacion-robots.md) | Robots, simuladores, contrato de adaptador |
| [registro.md](registro.md) | Decisiones, resultados de pruebas y pendientes |

## Archivos del prototipo

| Archivo | Qué hace |
|---|---|
| `app/lib/security/adapters.mjs` | Convierte eventos de ONVIF, Frigate, control de acceso, sensores, robots y guardias a un solo formato |
| `app/lib/security/engine.mjs` | Correlación, prioridades P1–P4, ciclo de vida del incidente, SLA, despacho, rondas, mensajes de Axira, reporte de turno |
| `app/lib/security/robots.mjs` | Simulador de robot: misiones, batería, regreso a base, respuesta a incidentes |
| `app/lib/security/demo-site.mjs` | Sitio ficticio (Caguas), equipos, guardias, ronda y guion de la demo |
| `app/seguridad/` | Pantalla del Command Center |
| `database/migrations/20261207_security_command_center.sql` | Esquema `axiomos_security`. **Propuesta: no se ha aplicado en Neon** |
| `tests/security-command-center.test.mjs` | 17 pruebas del motor |
| `tests/security-schema.test.mjs` | 3 pruebas del esquema en PGlite (Postgres en memoria) |

## Cómo probar

```bash
node --test tests/security-command-center.test.mjs tests/security-schema.test.mjs
npx next dev   # abrir http://localhost:3000/seguridad
```
