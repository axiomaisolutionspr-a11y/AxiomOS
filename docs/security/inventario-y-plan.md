# Inventario de herramientas y plan

## 1. Herramientas comprobadas el 7-dic-2026 en la sesión de Claude Code

| Recurso | Estado | Uso en el proyecto |
|---|---|---|
| Terminal Linux (4 CPU, 15 GB RAM, sin GPU) | ✅ | Desarrollo y pruebas |
| Node 22, npm, pnpm, Python 3.13, ffmpeg | ✅ | App Next.js, scripts, video de demo |
| Docker 29 | ✅ instalado | Más adelante: Frigate, Mosquitto (MQTT) o ROS 2 en contenedor (sin probar) |
| `psql` 16 (cliente) + PGlite | ✅ | Probar el esquema sin tocar Neon |
| Chromium + Playwright | ✅ | Pruebas de punta a punta y capturas de la demo |
| ROS 2 / Gazebo | ❌ no instalados | Fase 3: instalar ROS 2 Jazzy + Gazebo en modo servidor (Docker) |
| GitHub: `AxiomOS` (escritura), `Mi-Autopart`, `axiomauto-data` | ✅ | Solo se usa AxiomOS, en una rama aparte. Mi Autopart no se toca |
| Vercel (MCP) | ✅ | Preview automático de la rama y revisión de logs |
| Neon (MCP) | ✅ | **No se usó.** Aplicar el esquema requiere autorización y un respaldo primero |
| Stripe, Gmail, Google Calendar, Google Drive (MCP) | ✅ conectados | Fuera de alcance por ahora. Más adelante: cobro del servicio y avisos |
| Búsqueda web | ✅ | Investigación |
| Lectura de páginas web | ⚠️ parcial | La red de la sesión bloqueó los sitios oficiales de fabricantes. Solo abrió GitHub. Ver "Pendientes" |
| Artifacts de Claude | ✅ | Publicar reportes o la demo para compartir |
| Telnyx, Meta (guías de AxiomOS) | ✅ documentadas | Fase 4: alertas por llamada y WhatsApp |

## 2. Plan por fases

| Fase | Entregable | Estado |
|---|---|---|
| **1. Prototipo simulado** | Motor de incidentes + adaptadores + simulador de robot + pantalla demo + esquema SQL + pruebas | ✅ Hecho en la rama, con 20 pruebas |
| **2. Ingesta real en laboratorio** | Endpoint `/api/security/ingest` con firma HMAC, broker MQTT, Frigate con una cámara de prueba, guardar en Neon (rama de prueba) | Pendiente de autorización (Neon y equipo) |
| **3. Robot en simulación** | Puente ROS 2 Jazzy + Nav2 + Gazebo (servidor, sin GPU) → contrato de robot → Command Center | Pendiente |
| **4. Axira y CRM** | Avisos de incidente por WhatsApp/llamada con aprobación del operador; sitio ↔ cliente en AxiomOS; reporte de turno automático | Pendiente |
| **5. Primer conector comercial** | Verkada (webhooks firmados) o Milestone (WebSocket), según lo que usen los clientes en PR | Hace falta un cliente o equipo de prueba |
| **6. Robot físico** | Piloto con Spot + Orbit (la API mejor documentada) u otro robot tras revisión legal | Hace falta acuerdo con el fabricante y presupuesto |
| **7. Operación** | Usuarios por cliente (tenant), roles, auditoría, retención, guardias en app móvil, cumplimiento | Pendiente |

## 3. Reglas que sigue el proyecto

- Nada en producción ni en Neon sin autorización de Rolando. Respaldo primero.
- Sin claves en el repositorio. **El repo AxiomOS es público:** todo lo que se suba aquí se puede ver.
- Sin gastos sin autorización: compras, licencias, robots ni planes de pago.
- Ninguna función se da por terminada sin pruebas.
