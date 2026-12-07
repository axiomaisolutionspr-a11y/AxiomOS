# Registro de decisiones, resultados y pendientes

## 7-dic-2026: fase 1

### Decisiones
1. **Se construye dentro de AxiomOS, en la rama `claude/security-command-center`.** Así se reutiliza Axira, el CRM y el despliegue en Vercel. El código va en `app/lib/security/` y `app/seguridad/`, separado del CRM.
2. **El esquema de base de datos va aparte (`axiomos_security`).** Recordatorio: en AxiomOS el Preview de Vercel comparte la base de producción. Por eso la demo **no lee ni escribe en la base**: todo es en memoria.
3. **Motor puro en `.mjs`, sin dependencias**, igual que `crm-commands.js`. Se prueba con `node --test` y lo usan tanto el servidor como la pantalla.
4. **En P1 se prefiere un guardia humano sobre el robot.** El robot observa y graba, no interviene.
5. **Ultralytics YOLO no se usa en el SaaS sin licencia Enterprise.** Es AGPL-3.0. Para el prototipo de video: Frigate (MIT) u OpenCV (Apache 2.0).
6. **El audio de las cámaras viene apagado por defecto.** La Ley 66-1953 de PR exige consentimiento de todas las partes para grabar comunicaciones. Falta confirmar con abogado si aplica al audio ambiental.
7. **Unitree y Deep Robotics, solo después de revisión legal.** El 28-jul-2026 la FCC añadió robots móviles fabricados en el extranjero a la Covered List (dato del buscador; falta confirmar).

### Pruebas ejecutadas (evidencia)
- `node --test tests/security-command-center.test.mjs`: **17/17**.
- `node --test tests/security-schema.test.mjs`: **3/3** en PGlite. Cubren: migración idempotente, restricciones, cierre con nota obligatoria y bitácora que no se puede editar ni borrar.
- Suite completa del repo: 179 pasan y 2 fallan. **Esas 2 fallas también ocurren en `main` sin estos cambios** ("production commercial catalog…" y "compiled Brain routes price questions…"). No son de este proyecto.
- `npx eslint app/seguridad app/lib/security`: sin errores.
- `npx tsc --noEmit`: sin errores nuevos. El error `LayoutProps` de `app/layout.tsx` ya existía.
- Playwright contra `next dev`, recorriendo `/seguridad` a 10×:
  - Llegan 3 incidentes.
  - En P1 se ofrece primero un guardia.
  - Cerrar sin nota da error; con nota se resuelve.
  - El robot va al cuarto de servidores, detecta a una persona y el incidente sube de P3 a P2.
  - Sin errores de consola y sin desbordamiento horizontal en móvil (390 px).
- **Bug encontrado y corregido en la prueba:** la detección del robot quedaba en "Almacén", la zona fija del registro, en vez de la zona donde estaba el robot. Ahora los robots mandan `zoneId`. Hay una prueba nueva que lo cubre.

### Cambios fuera de los archivos nuevos
- `app/crm-page-flag.tsx` y `app/components/axira-live/AxiraLiveWeb.tsx`: se añadió `/seguridad` a las rutas donde no salen los widgets flotantes (BrainBot y Habla con Axira), igual que en `/prospectos`. Tapaban la consola.

### Pendientes
- [ ] **Abrir las páginas oficiales.** La red de la sesión bloqueó los sitios de fabricantes (onvif.org, developer.axis.com, doc.milestonesys.com, apidocs.verkada.com, docs.frigate.video, ultralytics.com, dev.bostondynamics.com, docs.ros.org…). La investigación se apoya en resultados del buscador; todo lo marcado "(buscador)" falta confirmarlo.
- [ ] Autorización para crear una rama de Neon de prueba y aplicar `20261207_security_command_center.sql` ahí, nunca en `br-proud-frog` (producción).
- [ ] Decidir si la demo `/seguridad` se publica en producción (merge a `main`) o queda solo en Preview.
- [ ] Fase 2: endpoint de ingesta con firma HMAC + Frigate/MQTT en Docker.
- [ ] Fase 3: ROS 2 Jazzy + Gazebo en Docker, sin GPU.
- [ ] Consulta legal: audio en PR, retención de video, UL 827/1981 si se ofrece monitoreo como central.

## 7-dic-2026: demo del CRM con el sector "Compañía de seguridad"

- **Estructura que ya existía:** `/prospectos/demo` (CRMWorkspace en modo demo). Toma sus ejemplos de `SECTORS` en `app/lib/crm/demo-data.ts`, que traía Óptica y Dealer.
- **Lo agregado:** el sector `seguridad`.
  - Prospecto que pide guardias de noche y cámaras para un almacén en Caguas.
  - Brain pregunta pies cuadrados, horario y equipo existente.
  - El próximo paso es una visita de evaluación.
  - 4 contactos ficticios: condominio, alarma sin monitoreo, farmacia con cámaras y patrullaje de un centro comercial.
- **Enlace:** desde el demo con "Compañía de seguridad" seleccionada se abre el Command Center en `/seguridad`.
- **Prueba (Playwright, local):**
  - Óptica y Dealer siguen con sus 4 contactos.
  - Seguridad muestra 4 contactos y el flujo de 5 pasos se completa con la conversación correcta.
  - El enlace navega a `/seguridad`.
- **Aviso que ya existía (no lo causó este cambio):** error de hydration en el demo. Los recordatorios de los contactos iniciales (Óptica) se calculan con `Date.now()` en el servidor y otra vez en el navegador; si cambia el minuto entre uno y otro, el texto no coincide.
