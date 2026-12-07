# AxiomAI Image Engine — Rebautizar autos (emblemas, tablilla, color)

Aprobado por Rolando el 6-dic-2026 con el Mercedes negro → "BRUBUS 7.3"
(frente v7 y atrás v4 son las versiones finales).

## Herramientas (todas gratis, uso comercial)
| Pieza | Herramienta | Licencia | Notas |
|---|---|---|---|
| Borrar logos/letras | LaMa (Samsung), ONNX `Carve/LaMa-ONNX/lama_fp32.onnx` (208 MB) | Apache-2.0 | Corre en CPU con `onnxruntime`; entrada fija 512×512 → se recorta un cuadro alrededor de la zona. Descargar con `HF_HUB_DISABLE_XET=1`. |
| Recortar el carro | rembg `isnet-general-use` | MIT | Máscara solo del carro para cambiar color. |
| Perspectiva | OpenCV `getPerspectiveTransform` (homografía) | Apache-2.0 | |
| Emblema cromado | `tools/image-engine/emblem.py` (propio) | AxiomAI | |
| Pendiente (requiere PyTorch: falta habilitar download.pytorch.org) | SAM (máscaras exactas), SD Inpainting | Apache / OpenRAIL | |

## Cómo funciona cada pieza
1. **LaMa**: red con convoluciones de Fourier (ve toda la imagen a la vez), entrenada tapando
   pedazos al azar de fotos (Places365). Rellena reflejos y rejillas sin manchas.
2. **Emblema cromado** (`chrome_emblem`, `chrome_from_mask`): letras → mapa de altura con bisel
   (transformada de distancia) → normales → reflejo de ambiente (cielo claro arriba, suelo oscuro
   abajo, franja de horizonte) → se mezcla con el color local de la pintura (`place`) + sombra de contacto.
3. **Perspectiva (lo más importante)**: el emblema NUNCA va derecho; se mapea a un cuadrilátero del plano real:
   - **Atrás**: la tablilla es un rectángulo conocido (marco ≈ 310 × 158 mm). Sus 4 esquinas en la foto
     dan la homografía H del plano trasero; los emblemas se definen en mm y se proyectan con H.
   - **Círculos (parrilla, tapas de gomas)**: medir el óvalo original (cv2.fitEllipse sobre el logo viejo)
     y poner el disco nuevo en ese mismo óvalo inclinado.
   - **Costado/guardalodo**: seguir los **bordes del panel/carrocería** alrededor del emblema
     (no la inclinación de las letras viejas, que engañan). En el Mercedes: pendiente ≈ −0.27.
     No cruzar juntas de puertas.
4. **Color**: solo dentro de la máscara del carro, en RGB con ganancias suaves
   (azul medianoche B×1.55 G×1.05 R×0.72), excluyendo emblemas, tablilla, luces y cromo;
   nunca en HSV con tono fijo (deja parches y se sale a la calle).
5. **Tablilla nueva**: dibujarla completa y nítida en el plano de la tablilla (no un cuadro blanco).

## Errores que ya cometimos (no repetir)
- Letras planas pegadas sin perspectiva ni relieve.
- Tinte aplicado a toda la foto o a las sombras de la calle.
- Relleno básico (Telea) que deja manchas → usar LaMa.
- Emblema más largo que el panel (cruzaba la puerta).
- Verificar siempre con recortes ampliados antes de entregar.

## Flujo
`tools/image-engine/ejemplo_mercedes_brubus.py`: LaMa borra → tablilla nueva → emblemas proyectados → tapas de gomas →
máscara rembg → color. Coordenadas medidas con rejillas ampliadas de la foto original.

## Notas legales
Nombres inventados (BRUBUS, no "Brabus"); la forma del carro sigue siendo reconocible:
bien para fondos de escenas, no como protagonista de anuncios.

## Completar autos cortados (outpainting) — 6-dic-2026
- PyTorch 2.9.1 desde PyPI (incluye libs CUDA; funciona en CPU). Modelos: `stable-diffusion-v1-5/stable-diffusion-inpainting`
  (fp16, CreativeML OpenRAIL-M) + `latent-consistency/lcm-lora-sdv1-5` (6 pasos). Script: `tools/image-engine/outpaint.py`.
- En CPU de 2 núcleos / 7 GB: máx. ~640×416, ~4–5 min por imagen; activar attention slicing y `vae.enable_tiling()` (sin eso, OOM).
- Resultados: McLaren (parte trasera), AMG GT (frente), Huracán (frente), Mustang GTD (ala completa). Con GPU: más resolución.
- Emblemas originales propios: toro (`bull.py`), caballo encabritado (`horse.py`) — nunca copiar logos reales.
- Alinear emblemas pequeños a una línea de la carrocería medida (p. ej. la línea del bonete, 3.4° en el AMG GT), no al logo viejo.
