# Resultados de pruebas (3-dic-2026)

Herramientas: `tools/avatar-qa/audit.py` (auditoría + `--gate`) y `tools/avatar-neural/lipsync_metrics.py`.
Mismo audio en antes y después (`bil_rolando.wav`, 14.0 s: frases lentas, rápidas, p/b/m, vocales, 3 pausas
largas). JSON completos en `evidence/`.

## Referencia humana (Rolando real, sin edición)
| Métrica | Grabación A (22 s) | Grabación B (20 s) |
|---|---|---|
| Movimiento de labios en pausas ≥ 1 s | 0.077 | — (sin pausas largas) |
| Nitidez boca/mejillas | 2.02 | 2.03 |
| Borde de la boca | 0.058 | 0.048 |
| Parpadeos/min | 13.5 | 5.9 |
| Desviación cabeza yaw/pitch/roll (°) | 0.87 / 3.43 / 0.32 | 4.57 / 3.81 / 1.95 |
| Variación de mirada | 0.118 | 0.192 |
| Variación de expresión | 0.083 | 0.148 |
| Hombros | 0.139 | 0.178 |

## Antes / después — Rolando en la oficina
| Métrica | Antes (`rolando_oficina.mp4`) | Después (`rolando_oficina_v2.mp4`) |
|---|---|---|
| Movimiento de labios en pausas largas | 0.122 | **0.057** |
| Variación de apertura en pausas largas | 0.0066 | 0.0015 |
| Nitidez boca/mejillas | 1.38 | **2.22** |
| Borde de la boca | 0.121 | **0.058** |
| Audio − video | 145 ms | **−15 ms** |
| Parpadeos/min | 0 | **12.8** |
| Cabeza yaw/pitch/roll (°) | 0.33 / 1.40 / 0.20 | 0.47 / 1.58 / 0.80 |
| Mirada | 0.049 | 0.079 |
| Expresión | 0.015 | 0.020 |
| Hombros | 0.083 | 0.115 |
| Desfase boca-voz | 0 ms | 0 ms |
| Pausas con boca cerrada | 0.85 | 0.97 |
| p/b/m cerradas (22) | 0.91 | 0.86 |
| **Compuerta de entrega** | **4/9** | **9/9** |

La grabación real A pasa 9/9; la B falla en duración del contenedor (54 ms, archivo de celular) y queda
justo en parpadeos — los umbrales no son más estrictos que una persona real.

## Ajustes probados de la recuperación (mismo audio, `final_rolando_pbm.mp4` como entrada)
| Versión | Cambio | Correlación | p/b/m | Pausas cerradas | Mov. en silencio |
|---|---|---|---|---|---|
| MuseTalk solo | — | 0.345 | 0.91 | 0.91 | 0.133 |
| r1 | biblioteca 12 s | 0.256 | 0.68 | 0.77 | 0.086 |
| r2 | biblioteca 56 s (3 grabaciones) | 0.362 | 0.82 | 0.88 | 0.112 |
| r3 | apertura ×6, silencio ×15 | 0.300 | 0.73 | 0.69 | 0.108 — peor: seguía "reproduciendo" la grabación |
| r4 | en silencio solo se permite quedarse | 0.299 | 0.77 | 0.78 | 0.094 |
| r5 | + p/b/m exigen boca real cerrada | 0.331 | 0.91 | 0.91 | 0.090 |
| **r6** | + reposo sin labios en "u" | **0.332** | **0.91** | **0.94** | **0.056** |

## Axira (mismo método)
- Su fuente está girada **35°** (yaw medio −35.3°): es la causa medida de que "siempre está de lado".
- La biblioteca (5.6 s) no tiene bocas parecidas: error de forma 0.13 (Rolando 0.03); la correlación cae de
  0.17 a −0.02. El sistema ahora lo detecta y **se queda con MuseTalk** (`shape_err > 0.06`).
- Sin parpadeos en su fuente: no se inventan.
- Conclusión: Axira necesita grabación o referencias nuevas de frente; el método no puede arreglarlo solo.

## Axira de frente con LivePortrait (3-dic-2026, segundo ciclo)
Fuente: cuadro de frente del video de Axira enviado por Rolando (giro 1°, cara de 184 px, grabación de pantalla).
Cuerpo: LivePortrait en CPU (sin InsightFace), movido por 4 s de Rolando ajustados con `tune_motion.py`.
Boca: MuseTalk v3; conducta 2-D suave; desfase corregido con `fix_av_offset.py`. Mismo audio (14.4 s).

| Métrica | Antes (`final_axira_es.mp4`) | lp1/lp3/lp5 (intentos) | **Después v2** | Humano |
|---|---|---|---|---|
| Giro medio (yaw) | **35.3°** de lado | — | **2.1°** de frente | — |
| Movimiento de labios en pausas largas | 0.216 | 0.049–0.102 | **0.038** | 0.077 |
| Pausas con boca cerrada | 0.51 | 0.92–0.97 | **0.92** | — |
| p/b/m cerradas (16) | 0.81 | 1.0 | **1.0** | — |
| Correlación boca-voz | 0.166 | 0.342–0.355 | **0.362** | 0.13 |
| Desfase | 0 ms | 80 ms → 0 tras corrección | **0 ms** (corregido 2 cuadros) | — |
| Parpadeos/min | 0 | 0 / 30–33.5 | **16.8** | 6–14 |
| Cabeza yaw/pitch/roll (°) | 1.99/2.05/4.91 | 1.87/5.68/0.56 | 1.73/4.52/0.45 | 0.9–4.6/3.4–3.8/0.3–2.0 |
| Nitidez boca/mejillas | 0.97 | 1.26–1.32 | 1.34 | 2.0 |
| Borde de la boca | 0.067 | 0.15 | 0.131 | 0.05 |
| **Compuerta** | **5/9** | — | **7/9** | — |

Nitidez y borde fallan por la fuente, no por la boca: el cuerpo de LivePortrait **sin** boca ya mide 1.56 / 0.275
(la cara mide 184 px y viene de una grabación de la pantalla del teléfono). Con el archivo original del video
de Axira deberían subir. Tiempo: LivePortrait ~8.5 s por cuadro en 2 núcleos (100 cuadros ≈ 14 min), MuseTalk ~9 min.

## Axira con el video nuevo ("Video sin título 11", 3-dic-2026, tercer ciclo)
El video trae el mismo clip de 5.2 s dos veces (0–5.2 s y 8.3–14 s) y un plano de un quiosco en medio. Se usó el clip.

**Cómo articula la Axira real** (medido en ese clip, con su audio): apertura media al hablar 0.068, rango 0.157
(nuestra v2: 0.072), velocidad de labios 0.25, cabeza 2.2/5.2/3.7°, expresión 0.20 (muy expresiva, sonríe mucho),
0 parpadeos en 5 s, y **en las pausas descansa sonriendo con los labios separados (0.03–0.04)**.
Verdad de terreno (MuseTalk reconstruyendo su propio video con su propio audio): correlación 0.75, la boca
generada adelanta 40 ms y abre 32 % menos. Calibración aprendida (ridge, λ = 1, validación 5 bloques): ×1.03 + 0.006.

| Métrica (mismo audio) | Antes | v2 (grabación de pantalla) | v3 (video nuevo directo) | **v4 (LivePortrait desde el video nuevo)** |
|---|---|---|---|---|
| Giro medio | 35.3° | 2.1° | 0.2° | **0.3°** |
| Pausas largas: movimiento | 0.216 | 0.038 | 0.109 | **0.044** |
| Pausas con boca cerrada | 0.51 | 0.92 | 0.15 | **0.90** |
| p/b/m cerradas | 0.81 | 1.0 | 0.94 | 0.94 |
| Correlación boca-voz | 0.17 | 0.36 | 0.18 | 0.33 |
| Cabeza yaw/pitch/roll (°) | 2.0/2.1/4.9 | 1.7/4.5/0.5 | 2.3/3.8/3.9 | 1.9/3.4/3.3 |
| Expresión | 0.168 | 0.035 | 0.214 | **0.162** |
| Nitidez (umbral relativo a su fuente 1.26) | 0.97 | 1.34 | 1.23 | 1.19 |
| Parpadeos/min | 0 | 16.8 | 0 | 0 (el parpadeo insertado quedó débil para el detector) |
| Compuerta | 5/9 | 7/9 | 6/9 | **7/9** |

v3 falló porque el cuerpo era el propio clip hablando y sonriendo con los labios abiertos: no había una boca
cerrada de reposo. v4 parte de un solo cuadro con los labios cerrados y toma de Axira solo la cabeza y la cara.
La búsqueda de bocas reales se descartó sola (error de forma 0.076 > 0.06): 5 s de Axira no alcanzan.

## Axira v5: cuerpo tan largo como la voz (3-dic-2026, cuarto ciclo)
Mismo método que v4 (LivePortrait desde `frontal_fuente_v4.jpg` + MuseTalk + conducta + sincronía), pero el
cuerpo sale de `extend_motion.py` (16.9 s, sin repetir ni rebobinar) con parpadeos y cejas planificados. Voz Kokoro
`ef_dora`, 16.6 s, 5 oraciones con 2 preguntas. Archivo: `evidence/axira_v5_cuerpo_largo.mp4`.

| Medida | v4 (cuerpo de 5.3 s en bucle) | v5 |
|---|---|---|
| Compuerta (relativa a la fuente) | 7/9 | **8/9** |
| Parpadeos/min (regla absoluta · relativa) | 0 · — | 14.5 · 14.5 |
| Parpadeos planificados vistos cerrados a ojo | — | 4 de 4 |
| Cabeza (suma de desviaciones) | 8.6° | 7.1° |
| Expresividad (expr_std) | 0.162 | 0.162 |
| Nitidez de la boca (blur_ratio, mínimo 1.26) | 1.19 | **1.08 (falla)** |
| Borde de la boca (seam) | 0.082 | 0.105 |
| Audio vs video | 16 ms | 3 ms |
| Cejas en preguntas (browInnerUp) | — | 0.70 vs 0.59 resto |

- Pausas de ≥ 1 s: esta voz no tiene ninguna, así que esas dos reglas "no aplican" (no se probó silencio largo).
- Saltos del grafo: los cambios más grandes entre cuadros caen en 3 de los 9 saltos (cuadros 142, 228, 313), con
  0.93 de diferencia media contra 0.66 del p99 normal; a ojo se ve como un giro de cabeza continuo, sin corte.
- Detector de parpadeo: en v5 las dos reglas coinciden. En v4 (cuadros 59–61, ojos cerrados a ojo) la absoluta
  daba 0 y la relativa 1; en Rolando fuente y Axira fuente, 0 y 0. `frontal_v2` (grabación de pantalla) no se
  pudo verificar a ojo. La validación es pequeña; repetirla con las grabaciones privadas de Rolando.

## Prueba de punta a punta
`render-video.mjs` con Rolando (voz clonada, 4.3 s, 1080×1920): MuseTalk → bocas reales → conducta →
auditoría. 7.5 min en 2 núcleos. Compuerta 9/9 (nitidez 2.35, 13.8 parpadeos/min, audio−video 3 ms).

## Escenarios pedidos que aún no se probaron
Inglés, preguntas, alegría, videos largos (> 1 min), manos y torso, tiempo real. Ver `KNOWN_ISSUES.md`.

## Axira v8 saludo (12-dic-2026): parpadeo corregido sobre v7
| Medida | v7 | v8 |
|---|---|---|
| Parpadeos (detector relativo + verificación a ojo) | 7 en 6.88 s (≈ 61/min) | 3 (26/min) en 1.44, 2.44 y 4.36 s |
| Cierres p/b/m (Axiom, Sabías, puedo, llamadas) | 4/4 | 4/4 |
| Duración audio/video | 6.88/6.88 s | 6.88/6.88 s |
| Saltos de 1 cuadro en la zona de ojos | — | 3 (cuadros 10, 76, 153): se ven como cambio de mirada; pendiente revisión de Rolando |
Comando: `python3 tools/avatar-behavior/blink_edit.py --video saludo.mp4 --remove 13-18,72-77,89-92,152-155 --out v8.mp4`
