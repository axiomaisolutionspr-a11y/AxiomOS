# Respuesta a la revisión externa QA V6 (3-dic-2026)

Material recibido: `CONTINUAR_CLAUDE.md`, paquete `axiomai_video_studio_QA_V6.zip` (analizador, compuerta de
torso, parche de reproducción para el avatar web antiguo) y `axira_v6_respiracion_experimental.mp4`.
Decisión del CEO que se mantiene: **un solo motor, dos proyectos** (`docs/proyectos/README.md`). Lo que la
revisión pide sobre la **compuerta de calidad** es del motor y se hizo ya. Lo que pide sobre el **cuerpo y la
nitidez de Axira** es del Proyecto 2 (en pausa) y queda anotado abajo con su bloqueo exacto.

## Hecho en este ciclo (motor, sirve a los dos proyectos)
| Pedido | Estado | Dónde |
|---|---|---|
| `render-video.mjs` ignoraba el código de salida de `audit.py` | **Corregido**: estado explícito APROBADO / FALLA / NO_EVALUADO / ERROR_AUDITOR / TIMEOUT / SIN_JSON; un reporte viejo nunca se lee; código y JSON deben coincidir | `tools/video-engine/avatar_gate.mjs` |
| "No aplica" contaba como OK | **Corregido**: ahora es NO_EVALUADO con su motivo | `tools/avatar-qa/audit.py` → `gate()` |
| Preview vs. comercial | **Hecho**: `preview` permite fallback identificado y NO_EVALUADO (lo reporta); `comercial` exige PASS en todo lo requerido, si no la salida se renombra `_NO_APROBADO` y el proceso sale con 3. El modo NO se toma del JSON del video (un cliente no puede autoaprobarse): `AXIOM_QA_MODE` u opción del servidor | `render-video.mjs` |
| Duración A/V ≠ desfase de boca | **Separados**: `av_abs_ms` (duración) y `mouth_lag_abs_ms` (correlación boca/voz, ±320 ms; umbral provisional 80 ms) | `audit.py` |
| Torso con Pose Landmarker, sin cámara ni cabeza | **Hecho** (ver abajo) | `tools/avatar-qa/torso.py` |
| Pruebas de regresión | **Hechas**: auditor que falla, sin JSON, timeout, código/JSON contradictorios, reporte viejo, torso congelado, pausa ausente, exportación válida, aprobación humana por nombre | `tests/avatar-gate.test.mjs` (10), `tools/avatar-qa/test_gate.py` (7) |
| Corpus con pausas ≥ 1 s | **Hecho**: Rolando, 3 frases con 1.3 s de silencio entre ellas | ver "Corpus con pausas" |

### Medición del torso (`torso.py`)
Hombros, codos, muñecas y caderas con MediaPipe Pose Landmarker (Apache 2.0), con visibilidad y cuadros
ausentes. El número principal es el **movimiento de la zona del torso** (flujo óptico entre los hombros y hacia
abajo, vector mediano = el torso moviéndose, no textura ni compresión), **relativo al fondo** de los lados.

Primeros intentos que no sirvieron (se documentan para no repetirlos): (1) el punto medio de los hombros del
Pose Landmarker tiembla ~0.02 anchos de hombro/s **incluso con el torso congelado**; (2) restar el movimiento
de cámara con correlación de fase de la franja superior metía ~0.04 px de ruido por cuadro.

| Video (mismo método) | Torso (anchos/s) | Cuadros quietos | Fondo (px/cuadro) |
|---|---|---|---|
| Rolando real (`fuente.mp4`, humano) | **0.0100** | **30 %** | — |
| Axira V5 | 0.0035 | 75 % | ver JSON |
| Axira V6 respiración (experimental) | 0.0034 | 76 % | ver JSON |
| V5 con el torso congelado a propósito | 0.0022 | 84 % | — |

Conclusión: coincide con la revisión externa. **V5 y V6 fallan por torso**; la respiración 2D de V6 no se
distingue de V5 con esta medición. V6 no se publica ni se integra. El umbral (≥ 0.005 anchos/s y ≤ 60 % de
cuadros quietos) es **provisional**: sale de una sola grabación humana; se recalibra con más.

### Compuerta estricta sobre V5 y V6 (modo comercial)
V5 antes: "8/9" (dos pruebas no aplicables contaban como OK). Ahora: 7 PASS, **3 FAIL** (nitidez de la boca
1.076 < 1.26; torso 0.0035; torso quieto 75 %), **2 NO_EVALUADO** (no hay pausas ≥ 1 s). Desfase de boca: 40 ms, pero
con correlación 0.07 la lectura no es confiable (ver `research/EXPERIMENTS.md` E1) → ahora NO_EVALUADO. V6: mismo resultado. **Ninguno está aprobado.**

### Corpus con pausas (la compuerta ya puede evaluar los silencios)
Voz Kokoro `em_alex`: "Hola, soy Rolando, de AxiomAI." + 1.3 s + "¿Necesitas ayuda con tus llamadas?" + 1.3 s +
"Te preparamos una demostración hoy mismo." (10.9 s) sobre `assets/characters/rolando/fuente.mp4`, **solo la capa
MuseTalk** (en esta sesión no están las grabaciones privadas de Rolando, así que no corren las bocas reales ni los
parpadeos de su biblioteca). Resultado en modo comercial: **FALLA**, sin NO_EVALUADO.
- Pausas evaluadas: 2.2–3.9 s y 6.2–7.9 s. Articulación 0.094 (límite 0.09, humano 0.077): **FAIL por poco**;
  apertura en pausas 0.0027: PASS.
- Torso 0.0107 anchos/s, 22 % quieto: PASS (es su cuerpo real).
- Fallan nitidez 1.49, borde 0.101 y parpadeo 0/min: justo lo que la capa de bocas reales y la de conducta
  corrigen cuando la biblioteca privada está (compuerta 9/9 del 3-dic). Comprueba que la compuerta no aprueba
  una capa intermedia.

## Proyecto 2 (Axira) — anotado, no se trabaja ahora
| Pedido | Bloqueo exacto |
|---|---|
| Nitidez (referencia de 60–120 s de Axira, alta resolución, sin overlays; comparar MuseTalk/LatentSync/LivePortrait) | Falta el material. LatentSync a 512 px requiere GPU (gasto, sin autorizar) |
| Cuerpo real (EchoMimicV2, Wan2.2 Animate, MimicMotion; manos con intención) | Todos requieren GPU; verificar licencias de pesos antes. No se intenta manos con deformación 2D |
| `behavior.head=0.3` y respiración separadas de la cabeza | Revisar cuando se retome Axira; la respiración 2D (V6) queda como ensayo de laboratorio |
| Axira Live (baja latencia) vs. Video Studio (calidad) como motores distintos | De acuerdo. El parche `axira-playback` del paquete es para el avatar web antiguo de `main`: **no se integró** |
| A/B de 30 y 60 s, inglés, sonrisa, manos, cambios de toma | Con material nuevo de Axira |

## Archivo CSV de AxiomAuto
`axiomauto-relaciones-pendientes-20261203.csv` (8 referencias cruzadas de piezas, estado "pendiente") es de
AxiomAuto Data, otro proyecto. No se mezcla con este.
