# Animación facial

## Parpadeo (hecho)
- Causa del "no parpadea": el corte de 12 s usado como cuerpo (`fuente.mp4`) **no tiene ningún
  parpadeo** (medido: 0/min); el video original de 22 s sí (13.5/min). Todo lo que salía del corte
  heredaba ojos sin parpadeo.
- Solución (`behavior.py`): se buscan parpadeos reales en la biblioteca (el ojo baja a < 60 % de su
  apertura y vuelve en ≤ 400 ms; 8 eventos en 56 s de Rolando). Se planifican ~14/min, con preferencia al
  inicio de pausas y fin de frase (los humanos parpadean más en las pausas; Nakano et al. 2009), nunca dos
  en 1.5 s. Cada parpadeo copia la ventana de −4…+4 cuadros del evento real, alineada ojo por ojo
  (esquinas del ojo + puente nasal) y mezclada con una máscara que cubre párpados, sin cejas ni nariz.
- Medido: 0 → 12.8 parpadeos/min (Rolando real: 5.9–13.5).
- Si la biblioteca no tiene parpadeos (Axira hoy) **no se inventan**: el registro lo dice.

### Parpadeo de Axira dibujado (4.º ciclo)
No había parpadeos reales utilizables (el de v4 era copiado y débil; la grabación de Rolando de esta sesión no
tiene ninguno). Se dibujan con los puntos de ojos de LivePortrait (11, 13, 15, 16 en y), calibrados en su cara:
valor relativo 12–18 cierra los ojos, ≥ 24 ya es mueca (`evidence/calibracion_parpadeo_axira.png`). Forma en el
tiempo: 3 cuadros cerrando, 1 cerrado, 4 abriendo. Se ponen al terminar un tramo de voz y cada 3.2–5.6 s.
Resultado: los 4 parpadeos planificados se ven cerrados y los detectan las dos reglas de `audit.py`.

## Nariz e identidad
- La máscara de la boca termina en la línea bajo la nariz (puntos 2, 50, 280, 205, 425): la nariz es
  siempre la del cuadro real. Desviación de la nariz respecto a los ojos: 5 px en 1080×1920 (antes 4 px;
  el ruido de MediaPipe en un video real es de 3–5 px).
- No se usa ningún modelo que "rehaga" la cara completa, así que la identidad no cambia.

## Mirada
- Variación de mirada: 0.049 → 0.079 (real 0.118–0.192). Subió por los parpadeos y la cabeza, no por
  movimientos de ojos. **Pendiente**: desplazamientos de la mirada (sacadas) copiados de la biblioteca,
  igual que los parpadeos; la biblioteca actual casi no tiene miradas a los lados.

## Cejas, sonrisa, mejillas
- Variación de expresión: real 0.083–0.148, nuestro 0.020. **Es el defecto más grande que queda**
  (ver `KNOWN_ISSUES.md`). Las grabaciones de Rolando tienen pocas cejas levantadas o sonrisas, y la
  recuperación solo puede mostrar lo que existe. Dos caminos:
  1. Grabar 1–2 min con intención: explicar, preguntar, sonreír, enfatizar (gratis, mejor calidad).
  2. Animación de retrato en GPU (LivePortrait, MIT) para cejas y cabeza — sin los detectores de
     InsightFace, que no son comerciales.
- FACS: las unidades de acción usadas como guía son AU1+AU2 (cejas arriba en preguntas y énfasis),
  AU6+AU12 (sonrisa real, con mejillas), AU45 (parpadeo). MediaPipe entrega 52 "blendshapes" del mismo
  estilo (browInnerUp, mouthSmile…), que es lo que mide `audit.py`.

### Cejas con intención (4.º ciclo)
Las preguntas se ubican con `sentences.py` + los tiempos de palabra del alineador, y las cejas (puntos 1 y 2 de
LivePortrait, 0.009) suben sobre las últimas ~3 palabras; las exclamaciones, un poco menos y más corto. Medido
con MediaPipe: browInnerUp 0.70–0.71 durante las preguntas vs. 0.59 el resto. Es sutil a propósito.

## Axira de frente (LivePortrait, 3-dic-2026)
- Causa medida de "siempre de lado": su único video estaba girado 35°. Ninguna capa de boca podía arreglarlo.
- Solución: un cuadro de frente de un video autorizado (`assets/characters/axira/frontal_fuente.png`) animado
  con LivePortrait (puntos clave 3-D implícitos + deformación; Guo et al. 2024, arXiv 2407.03168), movido por
  movimiento real **ajustado** (`tune_motion.py`):
  - labios ×0 (la boca la pone MuseTalk con el audio de Axira; nada del habla del conductor se cuela),
  - ojos: solo cambios rápidos (< 1.2 s) ×1.8 y un solo parpadeo por ciclo (las caídas lentas de los ojos
    de Rolando se veían como "ojos cerrados 2–3 s"),
  - cejas/mejillas ×0.45 (al 100 % se copiaban las muecas de Rolando),
  - cabeza ×1.0 (×1.3 levantaba demasiado la barbilla: pitch 5.7°).
- Recorte 2.8 en vez de 2.3: el borde del pegado cae en el pelo y el fondo, no en la frente.
- Resultado: giro 35° → 2°, parpadeo 0 → 16.8/min, compuerta 5/9 → 7/9.
