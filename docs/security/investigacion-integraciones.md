# Investigación: integraciones de cámaras, acceso, guardias y edificios (7-dic-2026)

> **Cómo se hizo:** la red de la sesión no dejó abrir las páginas oficiales. Cada dato sale del resumen del **buscador** sobre la URL oficial indicada. Antes de firmar un contrato o comprometer la arquitectura, confirmarlo abriendo la página.

## Video / cámaras

| Plataforma | Integración | Eventos | Partner | Fuente |
|---|---|---|---|---|
| ONVIF S/T/M/G | Estándar de dispositivo (SOAP + RTSP) | T: movimiento y manipulación. M: analítica (objetos, conteo, matrículas) por metadatos o **MQTT**. G: grabación en el equipo | No | https://www.onvif.org/profiles/profile-m/ |
| Axis VAPIX | API local del equipo | Puente MQTT de eventos y eventos por WebSocket (`/vapix/ws-data-stream?sources=events`) | Docs públicas | https://developer.axis.com/vapix/network-video/mqtt-event-bridge/ |
| Hikvision HikCentral Pro OpenAPI | REST (Artemis) | Suscripción a eventos y alarmas | **Sí**: portal TPP | https://tpp.hikvision.com/tpp/HCPIntegration |
| Milestone XProtect | API Gateway: REST + **WebSocket Events & State** (estable desde 2024 R2) | Eventos y alarmas en tiempo real | Docs públicas | https://doc.developer.milestonesys.com/mipvmsapi/api/events-ws/v1/ |
| Genetec Security Center | SDK .NET y Web-based SDK | — | **Sí**: programa DAP (el SDK no cuesta, el soporte sí) | https://developer.genetec.com/r/en-us/development-acceleration-program/what-are-the-costs-associated-with-the-sdk |
| Verkada | REST cloud + **webhooks firmados** (`Verkada-Signature`) | Cámaras, acceso, alarmas, sensores | No: basta la API key del cliente | https://apidocs.verkada.com/reference/event-based-webhooks |
| Eagle Eye Networks v3 | REST cloud, eventos por SSE o webhook | Movimiento y otros | Hay que pedir credenciales | https://developer.eagleeyenetworks.com/docs/event-subscriptions |

## Video con IA (código abierto)

| Componente | Licencia / implicación | Fuente |
|---|---|---|
| Frigate NVR (eventos MQTT `frigate/events`) | **MIT**. El nombre y logo son marca de Frigate, Inc. | https://github.com/blakeblackshear/frigate |
| Ultralytics YOLO | **AGPL-3.0**. Un SaaS que lo use necesita **licencia Enterprise** o tiene que publicar todo su código | https://www.ultralytics.com/licensing |
| NVIDIA DeepStream | EULA de NVIDIA. Requiere GPU | https://forums.developer.nvidia.com/t/understanding-deepstream-sdk-commercial-licensing/277386 |
| OpenCV | Apache 2.0 (desde 4.5.0) | https://opencv.org/opencv-is-to-change-the-license-to-apache-2/ |

## Control de acceso e intrusión

| Sistema | Integración | Fuente |
|---|---|---|
| Brivo | REST + suscripción a eventos. OAuth2 + API key. Programa de partners | https://apidocs.brivo.com/ |
| Avigilon Alta (Openpath) | "Event Forwarder": un HTTP POST a nuestra URL | https://openpath.atlassian.net/wiki/x/BIAok |
| LenelS2 OnGuard | OpenAccess (HTTPS). Programa OAAP con certificación | https://buildings.honeywell.com/us/en/brands/our-brands/lenels2/security-solutions/third-party-integration/oaap |
| Verkada Access | Eventos, webhooks y apertura de puertas por API (queda en la bitácora) | https://apidocs.verkada.com/reference/access-events-guide |
| Alarm.com | Web Services **solo para dealers/partners** | https://answers.alarm.com/ADC/Partner/Partner_Tools_and_Services/Growth_and_Productivity_Services/Integrations/Alarm.com_Web_Services/Getting_Started_with_Alarm.com_Web_Services |
| SIA DC-09 / Contact ID | Estándar del panel a la central por IP. Admite cifrado AES | https://www.securityindustry.org/industry-standards/dc-09-2021/ |

**No verificados:** Genetec Synergis, DSC, Resideo (sin API pública), AXIS Camera Station.

## Guardias

| Sistema | Integración | Fuente |
|---|---|---|
| TrackTik (Trackforce) | REST `/rest/v1` con OAuth2. Rondas: `POST /rest/v1/checkpoints/{id}/scan/`. Acceso pagado o por acuerdo de partner | https://support.tracktik.com/hc/en-us/articles/23766427749143-Extended-API-Documentation-Support-and-Status |
| Silvertrac | Comprado por Trackforce. Sin documentación de API pública | https://www.trackforce.com/resources/blog-articles/silvertrac-software-joins-trackforce-valiant/ |

Conceptos de la industria (conocimiento general, sin una fuente concreta):
- Ronda con puntos QR, NFC o BLE.
- Reporte diario de actividad (DAR).
- Reporte de incidente.
- Órdenes de puesto.

## Edificios

- **Niagara (Tridium):** es el agregador más práctico (BACnet, Modbus, MQTT y REST hacia la nube). En jul-2025 se publicaron vulnerabilidades críticas, parcheadas en 4.14.2u2, 4.15u1 y 4.10u11 ([fuente](https://thehackernews.com/2025/07/critical-flaws-in-niagara-framework.html)).
- **BACnet y Modbus no deben exponerse a internet.** Hace falta un **gateway en sitio** que hable MQTT hacia la nube.

## Cumplimiento (PR / EE. UU.)

| Tema | Hallazgo | Fuente |
|---|---|---|
| Audio | Ley 66-1953: consentimiento de todas las partes para grabar comunicaciones. Falta confirmar si sigue vigente y si aplica al audio ambiental | https://bvirtualogp.pr.gov/ogp/Bvirtual/leyesreferencia/PDF/66-1953.pdf |
| Video | La Constitución de PR, Art. II §8, protege la intimidad. No se encontró una ley general de videovigilancia privada | — |
| UL 827 / UL 1981 | Solo aplica si se opera como central de monitoreo certificada por UL | https://webstore.ansi.org/standards/ul/ul827ed20222026 |
| CJIS | Solo con acceso a datos de justicia criminal. No aplica a seguridad privada normal | https://le.fbi.gov/cjis-division/cjis-security-policy-resource-center/policy-and-implementation |
| Retención | No se encontró un plazo legal en PR. Debe ser configurable por cliente | — |

## Recomendación para el MVP
1. **MQTT + Frigate**, o ONVIF a través de un agente en sitio: sin licencias, sirve con cámaras genéricas y obliga a construir el gateway que también hace falta para edificios.
2. **Verkada:** un solo conector cubre video, acceso y alarmas con webhooks firmados, y no pide programa de partner.
3. **Milestone XProtect (WebSocket Events):** el VMS más común entre integradores. Eagle Eye queda como alternativa en la nube.
