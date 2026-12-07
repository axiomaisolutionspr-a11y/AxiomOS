# Investigación: robots de seguridad, simulación y contrato de adaptador (7-dic-2026)

> **Fuentes:**
> - **(abierta):** la página se abrió y se leyó. Solo funcionó con GitHub.
> - **(buscador):** el dato viene del resumen del buscador, sin abrir la página. Falta confirmarlo.

## Robots con integración documentada

| Robot | Integración | Protocolo | ¿Acuerdo? | Fuente |
|---|---|---|---|---|
| Boston Dynamics Spot | spot-sdk v5.2.0 (Python) | gRPC + protobuf, TLS | No verificado | https://github.com/boston-dynamics/spot-sdk (abierta) |
| Spot Orbit | API REST v1 + webhooks firmados HMAC-SHA256 (`Orbit-Signature`) | REST | Requiere Orbit | https://github.com/boston-dynamics/spot-sdk/blob/master/docs/concepts/orbit/about_orbit.md (abierta) |
| Spot + ROS 2 | spot_ros2 (comunitario, RAI Institute) | ROS 2 Humble | No | https://github.com/bdaiinstitute/spot_ros2 (abierta) |
| Knightscope K5 / KSOC | Anunciaron "API Access" en 2023. Sin documentación pública | — | Sí (suscripción MaaS) | https://www.knightscope.com/maas/ (buscador) |
| Cobalt Robotics | Integraciones con Genetec, LenelS2 y CCure. Sin API pública | — | Sí | https://www.genetec.com/partners/partner-integration-hub/cobalt-robotics-inc/alarm-response (buscador) |
| Unitree Go2/B2/G1 | unitree_sdk2 (BSD-3), unitree_ros2 | DDS / ROS 2 | No | https://github.com/unitreerobotics/unitree_sdk2 (abierta) |
| Deep Robotics Lite3/X30 | MotionSDK (MIT) | UDP / ROS 2 | No | https://github.com/DeepRoboticsLab/Lite3_MotionSDK (abierta) |
| SMP Robotics | Video ONVIF hacia VMS. La API es solo para desarrolladores autorizados | ONVIF | Sí | https://smprobotics.com/security_robot/robot-security-system/ (buscador) |
| Skydio Dock / Cloud | API pública (OpenAPI) + webhooks | REST | Cuenta de Skydio Cloud | https://github.com/Skydio/skydio-cloud-api-examples (abierta) |
| ANYbotics ANYmal | SDK C++/Python | gRPC | Sí | https://developer.siemens.com/anybotics/overview.html (buscador) |

- **Precios:** el Go2 base cuesta $2,800 en la tienda oficial. El resto no está publicado o no se pudo verificar.
- **⚠️ FCC:** el 28-jul-2026 la FCC añadió robots móviles fabricados en el extranjero a la Covered List. Los modelos ya autorizados siguen a la venta, pero los futuros podrían bloquearse. Fuente: https://spectrum.ieee.org/fcc-covered-list-mobile-robots (buscador). Hay que revisarlo antes de ofrecer Unitree o Deep Robotics.
- **Puerto Rico:** no se encontró venta ni servicio en PR de ningún fabricante.

## Simulación sin hardware (4 CPU, sin GPU)

| Opción | ¿Sirve aquí? | Fuente |
|---|---|---|
| **ROS 2 Jazzy (LTS hasta 2029) + Nav2 + Gazebo Harmonic** | **Sí**, en modo servidor (`gz sim -s`). Usar sensores sin GPU (LIDAR simple o pose) | https://github.com/ros-infrastructure/rep/blob/master/rep-2000.rst (abierta) |
| Isaac Sim | No: necesita GPU RTX | https://github.com/isaac-sim/IsaacSim (abierta) |
| Webots | Posible con Xvfb. Sin probar | https://github.com/cyberbotics/webots (abierta) |
| unitree_mujoco | Solo control de bajo nivel. No simula patrullas | https://github.com/unitreerobotics/unitree_mujoco (abierta) |
| Mocks gRPC de Spot | Sirven para pruebas de contrato, no para misiones | (buscador) |

Mientras tanto, el prototipo usa su propio simulador 2D (`app/lib/security/robots.mjs`), que ya habla el contrato neutral.

## Contrato neutral propuesto (fases 3 y siguientes)

| Mensaje | Campos |
|---|---|
| Envelope | `schema_version`, `msg_id`, `robot_id`, `site_id`, `vendor`, `ts`, `correlation_id` |
| Telemetría (1–5 Hz) | `pose{frame_id,x,y,z,yaw}`, `velocity`, `battery{pct,charging}`, `mode`, `connectivity`, `health[]` |
| Misión | `mission_id`, `type` (patrol\|goto\|inspect\|return_to_dock\|stop), `waypoints[]{pose, actions[]}`, `timeout_s`, `on_failure` |
| Estado de misión | `state` (queued\|running\|paused\|succeeded\|failed\|aborted), `current_waypoint`, `progress_pct`, `error` |
| Alarma | `severity`, `category`, `pose`, `media[]{type,url,sha256}`, `ack_required`, `source_raw` |
| Video | `streams[]{camera_id, protocol webrtc\|rtsp\|hls, url, auth}` |

## Recomendación
- **Simulador de referencia:** ROS 2 Jazzy + Nav2 + Gazebo en Docker, sin GPU.
- **Primer piloto físico:** Spot + Orbit, que es la API mejor documentada.
- **Unitree y Deep Robotics:** solo después de la revisión de la FCC.
- **Knightscope, Cobalt, SMP y Asylon:** exigen relación comercial antes de dar acceso a la API.
