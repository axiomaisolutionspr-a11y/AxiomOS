# Demo real de seguridad: cámara + alarma + SMS por Telnyx

Estado: el código está listo en la rama `claude/crm-modulo-seguridad`. **No está en producción** y **las tablas no existen todavía**.
Cada paso marcado con 🔐 necesita autorización de Rolando. Los que tienen 💲 cuestan dinero.

## Cómo funciona

```
Cámara (red local) ──aviso HTTP──▶ Puente local (PC o Raspberry Pi, misma red)
                                         │  firma HMAC con SECURITY_BRIDGE_SECRET
                                         ▼
                     https://www.axiomaisolutions.org/api/seguridad/eventos
                                         │  verifica firma → motor de incidentes → base (axiomos_security)
                                         ▼
                 CRM /prospectos/seguridad (con PIN)  +  SMS por Telnyx a los teléfonos del cliente (P1/P2)
```

- Vercel no puede entrar a la red de la cámara; por eso hace falta el puente local. El puente solo **sale** por HTTPS: no hay que abrir puertos en el router.
- Las contraseñas de la cámara se quedan en la cámara. Ni el puente ni el CRM las guardan (el CRM las rechaza si alguien las escribe).
- Usa `https://www.axiomaisolutions.org` (con `www`): el dominio sin `www` redirige y el puente no sigue redirecciones.

## Qué comprar 💲 (decisión de Rolando)

1. **Una cámara Reolink con webhook.** Reolink manda un aviso HTTP POST cuando detecta movimiento. Hay que configurarlo en *Settings → Surveillance → Push → Webhook*.
   - **Antes de comprar:** confirma en la página del modelo que tiene *Webhook*. No todos los modelos lo tienen.
   - **Sin NVR:** la cámara tiene que ir conectada directo, porque detrás de un NVR el webhook no funciona.
   - **Fuente:** [Reolink: Overview of Webhook](https://support.reolink.com/hc/en-us/articles/46238508855193-Overview-of-Webhook-in-Reolink-Cameras).
   - Para alimentarla:
     - Cámara PoE: un switch o inyector PoE.
     - Cámara WiFi: basta con el enchufe.
2. **Algo que corra el puente las 24 horas.**
   - Sirve cualquier computadora con Node 18 o más nuevo, o una Raspberry Pi.
   - Debe estar en la misma red que la cámara.
3. **No recomiendo Hikvision ni Dahua** para un negocio de seguridad en PR/EE. UU. La FCC prohibió autorizar equipos nuevos de esas marcas desde 2022 ([TechCrunch](https://techcrunch.com/2022/11/28/fcc-huawei-zte-hikvision-hytera-dahua-ban/amp)).
4. **Más adelante (fase 2):** Frigate en una mini PC. Sirve para detectar personas y vehículos con cualquier cámara ONVIF/RTSP y para ver video en vivo ([hardware recomendado](https://docs.frigate.video/frigate/hardware)).

## Número de Telnyx para las alertas 🔐💲

- Comprar un número en Telnyx y asignarle un *Messaging Profile*.
- Para mandar SMS de negocio desde un número +1 (incluye 787/939) hay que registrar la marca y la campaña **10DLC**. También se puede usar un número toll-free **verificado**.
- Tiene cargos y puede tardar días ([Telnyx: 10DLC fees](https://support.telnyx.com/en/articles/5634625-10dlc-fees-and-charges)).
- Mientras no esté aprobado, los SMS pueden no llegar.

## Variables en Vercel 🔐 (Rolando escribe los valores; nadie más los ve)

| Variable | Dónde | Para qué |
|---|---|---|
| `SECURITY_BRIDGE_SECRET` | Production (y Preview si se prueba ahí) | Secreto compartido con el puente. Mínimo 24 caracteres al azar. |
| `SECURITY_TELNYX_FROM` | Production | El número de Telnyx de seguridad, formato +17875550100. |
| `SECURITY_TELNYX_MESSAGING_PROFILE_ID` | Production (opcional) | Perfil de mensajería del número. |
| `SECURITY_ALERTS_ENABLED` | Production | `true` para enviar SMS reales. Sin esto no se envía nada. |

`TELNYX_API_KEY` ya existe. En Preview **nunca** se mandan SMS, aunque las variables estén puestas.

## Base de datos 🔐

1. Respaldo de producción: rama Neon desde `br-proud-frog-avxt19iu`.
2. Aplicar `database/migrations/20261207_security_command_center.sql` y luego `20261208_security_real_demo.sql`. Las dos son aditivas, con `IF NOT EXISTS`, y no tocan tablas del CRM.

Recomendación: probar primero en una rama Neon de prueba, no en producción.

## Pasos el día de la cámara

1. **En el CRM:** `/prospectos/seguridad` → *Nuevo cliente* (con su teléfono para alertas) → *Agregar zona* → *Registrar equipo: Cámara*. Copia el **ID del cliente** y el **ID de la cámara**.
2. **En la computadora del puente:** copia la carpeta `tools/security-bridge/`.
   - Crea `bridge.config.json` a partir de `bridge.config.example.json` y pega los dos IDs.
3. **Arranca el puente.** Los secretos van en variables, no en archivos del repo:
   ```
   SECURITY_BRIDGE_SECRET=<el mismo de Vercel> BRIDGE_LOCAL_TOKEN=<16+ caracteres al azar> node bridge.mjs
   ```
4. **Prueba sin la cámara:** `node bridge.mjs probar entrada`. En el CRM debe aparecer el aviso.
5. **En la cámara (Reolink):** en *Webhook*, pon `http://<IP-del-puente>:8787/camara/entrada?k=<BRIDGE_LOCAL_TOKEN>`.
   - Usa *Test* y luego pasa frente a la cámara.
6. **En el CRM:** *Armar total* y pasa frente a la cámara. Debe abrirse una alerta y llegar el SMS al teléfono del cliente, si las alertas están activas.

## Lo que falta (fases siguientes)

- **Video:** foto o clip del momento y video en vivo. Necesita Frigate o go2rtc y un túnel seguro.
- **Axira:** que llame al cliente en un P1 (llamada por Telnyx) y que el cliente confirme por SMS.
- **Rotación de secretos:** un secreto por cliente para el puente, rotable.
- **Escala:** cola y reintentos para muchos sitios y cámaras.

## Registro de pruebas en Neon (7-dic-2026)

- **Rama de prueba:** `qa-seguridad-demo-real-20261207` (`br-long-glitter-avh4z01i`), creada desde producción (`br-proud-frog-avxt19iu`) con autorización de Rolando.
- **Migraciones:** `20261207` y `20261208` quedaron aplicadas ahí (13 tablas). Aplicarlas por segunda vez no dio error.
- **Recorrido probado en Neon real, con las mismas consultas del código:**
  - crear cliente, zona y equipos;
  - armar la alarma;
  - registrar el evento y abrir el incidente P2;
  - reservar el SMS: la primera vez sí, la segunda no se duplica;
  - cerrar como falsa alarma con nota.
- **Rechazos comprobados:**
  - editar la bitácora (solo se agrega);
  - modo de alarma inválido;
  - cerrar un incidente sin nota.
- **Producción:** sigue sin el esquema `axiomos_security` (0 tablas).
- **Datos de prueba que quedaron en la rama QA:** el cliente `site-qa-demo-0001`, con su incidente `INC-qa-1`.
