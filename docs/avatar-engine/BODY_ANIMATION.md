# Cabeza y cuerpo

## Hecho en CPU (`behavior.py`)
Campo de desplazamiento 2-D por cuadro:
- **Cabeza**: transformación completa (giro, desplazamiento).
- **Hombros**: 35 % del movimiento de la cabeza; **borde inferior**: 0 (el cuerpo sigue a la cabeza
  como en una persona sentada, sin "flotar").
- **Asentimientos** con intención: al inicio de cada frase (1.6°) y en el golpe de voz más fuerte de cada
  frase larga (2.2°, énfasis), con 0.8° de inclinación lateral. Escuchando: asentimiento suave cada ~2.8 s.
- **Balanceo** lento (ruido suave de 2.5–4 s), más amplio al hablar que al escuchar.
- **Respiración**: hombros suben ~1.2 % del ancho de la cara; inhalación ~350 ms antes de cada frase y
  ciclo de ~4 s en reposo.

Medido con el mismo audio: suma de desviaciones de la cabeza 1.96° → 2.85°, inclinación lateral
0.20° → 0.80° (real: 0.32–1.95°), movimiento de hombros 0.083 → 0.115 (real: 0.139–0.178).

**Límite honesto:** una deformación 2-D no gira la cabeza en 3-D. Los asentimientos se ven como
desplazamiento, y el giro izquierda-derecha (yaw) apenas cambia (0.33° → 0.47°; real 0.87–4.57°). Para
girar de verdad hace falta grabarlo (la recuperación lo copiaría) o un modelo en GPU.

## Manos, torso, caminar (necesita GPU o grabación)
Igual que en `docs/video-engine/ESCENAS.md`: con grabación de la persona caminando/gesticulando se
guía el movimiento con Wan2.2-Animate o MimicMotion (Apache); gestos desde el audio con EchoMimic V2/V3
(Apache) o modelos de gestos 3-D (EMAGE depende de SMPL-X, licencia no comercial). Prueba en GPU de
~$3–5 propuesta, **no autorizada todavía**.
