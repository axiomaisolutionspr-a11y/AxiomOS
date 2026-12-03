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
