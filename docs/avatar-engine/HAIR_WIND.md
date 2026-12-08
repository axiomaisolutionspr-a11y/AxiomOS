# Cabello, barba y viento — qué funciona y qué no (6-dic-2026)

## Conclusión corta
- Mover píxeles en 2D (`hair_wind.py`, mechones con retardo) **no** simula cabello: no crea huecos entre mechones,
  puntas sueltas ni oclusión. Se queda como herramienta de estabilización, no de viento.
- El modelo de avatar que habla (LongCat-Video-Avatar 1.6) **ignora** el viento escrito en el prompt (v9: tres
  versiones casi idénticas).
- El modelo general de video (LongCat-Video base, image-to-video) **sí** obedece el viento: genera mechones que se
  separan, puntas que vuelan y raíces que se quedan. Es la base actual para viento.
- Falta juntar viento + voz: se prueba InfiniteTalk (doblaje "sparse-frame" sobre Wan2.1-I2V-14B) sobre las tomas
  de viento. Ojo: InfiniteTalk solo toma un cuadro clave cada ~72 cuadros de la toma; lo que pasa entre cuadros
  clave (labios y cabello) lo vuelve a generar guiado por el prompt. No copia el movimiento del cabello de la toma.

## Mediciones (`tools/avatar-qa/hair_self_motion.py`, toma por toma, sin comparar contra otra)
Movimiento propio del cabello = flujo óptico en el cabello por debajo de las cejas menos el movimiento de la cabeza
(modelo afín ajustado en la piel de la cara), en % del ancho de la cara por segundo.

| Toma (LongCat base, 480p, 15 fps, semilla 7) | p95 | media | band_corr (1 = bloque) | band_cv | raíces | fondo |
|---|---|---|---|---|---|---|
| Axira sin viento | 12.7 | 5.2 | 0.95 | 0.66 | 4.0 | 10.3 |
| brisa ligera 5–10 km/h | 58.3 | 19.2 | 0.86 | 0.82 | 7.4 | 11.1 |
| brisa moderada 20–30 | 79.7 | 25.7 | 0.80 | 0.84 | 9.6 | 12.1 |
| viento fuerte 50–65 | 102.4 | 31.9 | 0.77 | 0.87 | 12.0 | 11.7 |
| muy fuerte 80–100 | 104.4 | 40.9 | 0.77 | 0.81 | 18.6 | 43.8* |
| huracanado 130–150 | 106.0 | 36.4 | 0.77 | 0.78 | 18.3 | 30.7* |
| ráfagas frontales | 83.4 | 25.8 | 0.82 | 0.85 | 10.1 | 12.7 |
| huracán por detrás | 74.2 | 26.7 | 0.71 | 0.81 | 12.3 | 29.0* |

\* el "fondo" sube porque la cámara se aleja/reencuadra en esas tomas, no porque los árboles se muevan.

Comparación: v9 (LongCat-Avatar, viento solo en el prompt) daba band_corr 0.97–0.98 en las tres versiones.

## Problemas que siguen
- El viento sale simétrico (el pelo vuela a los dos lados) aunque el prompt diga "desde su izquierda".
- Los árboles casi no responden hasta "muy fuerte": el viento no es coherente entre cabello y vegetación.
- En "muy fuerte" y "huracanado" el modelo cambia el plano (se aleja), Axira se ríe y se toca el pelo; el logo
  cambia en algunos cuadros.
- Por encima de "fuerte" el cabello ya no aumenta (p95 ~102–106): el modelo satura.

## Siguiente nivel (si lo 2D/generativo no alcanza)
Flujo 3D con física real: Axira/Santa en 3D desde fotos → peinado con curvas guía (raíz anclada, rigidez y
amortiguación por mechón) → simulación (Houdini Vellum, que usa Position Based Dynamics, o Blender) con campos de
viento y ráfagas → cara con Audio2Face / MetaHuman → render en el escenario. Herramientas gratis para empezar:
Blender (hair curves + simulación), MetaHuman (Unreal, licencia gratuita para uso en Unreal).

## Fuentes consultadas
- Disney Animation, "Simulating Wind Effects on Cloth and Hair in Disney's Frozen" (SIGGRAPH 2014, solo resumen:
  cambios en el simulador, campos y "windicator"/rigs de ráfagas en el flujo de producción).
- Disney Animation, "The Art and Technology of Simulating Hair in Disney's Moana" (SIGGRAPH 2017, resumen: nuevo
  modelo y tipo de dato de cabello, colisiones rehechas para cabello largo y rizado).
- SideFX Houdini: Hair and fur (guías desde la piel, Guide Process con Clump/Frizz/Bend, Simulate Guides) y Vellum
  (Position Based Dynamics para tela, cabello, etc.).
- InfiniteTalk (MeiGen, Apache 2.0): doblaje "sparse-frame" de video a video y de imagen a video.
