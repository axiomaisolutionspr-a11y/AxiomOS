# Construcción del avatar sin deformar la nariz

El constructor `tools/avatar-builder/build_face.py` (solo OpenCV, Apache 2.0) genera la carpeta del avatar a partir de un video **autorizado** de la persona hablando de frente.

## Principio
La cara se dibuja con **una sola foto base**. Solo se reemplaza un parche de labios y mandíbula. Lo que no está en el parche (nariz, ojos, cejas, pelo, ropa, fondo) es siempre la misma foto, así que **no puede deformarse**.

## Pasos
1. **Recorte** del video (`crop`) y escala de salida (`out_w`, `out_h`). En el video de Axira se limita la altura a 1000 px para evitar la franja blanca inferior.
2. **Cuadro base** (`base_frame`): boca relajada, mirada estable.
3. **Anclajes estables** (`anchor_box`): ojos, cejas y puente de la nariz. Ahí se buscan rasgos ORB (3000) y se emparejan con cada cuadro de visema (Hamming, cross-check, mejores 400).
4. **Alineación** de cada cuadro con la base: `estimateAffinePartial2D` + RANSAC (umbral 2 px) → solo rotación, escala y traslado (sin deformar).
5. **Máscara** poligonal difuminada (`mouth_poly`, `mouth_feather`) que cubre labios y mandíbula; su borde superior queda **debajo** de la nariz.
6. **Lectura exacta de cuadros** con `ffmpeg select=eq(n,N)` (el video tiene cuadros duplicados).
7. Se escribe `base.jpg`, una imagen por visema (ya mezclada sobre la base, con el borde difuminado) y `manifest.json` con `mouthRegion` y el informe de calidad (inliers y error del anclaje por visema).

## Configuración usada para Axira
- Video: `Axira_y_santa_scene_2.mp4` (propiedad de AxiomAI, autorizado por el dueño).
- Salida 480×576, `mouthRegion` = [154, 196, 136, 115].
- Cuadros: rest 184, mbp 185, half 186, s 188, e 190, i 193, a 174, o 179, u 181.
- “F/V” usa `half` (no había un cuadro claro de F).

## Repetir para otro avatar
```bash
python3 tools/avatar-builder/build_face.py config.json   # config: video, crop, base_frame, anchor_box, mouth_poly, visemes{forma: cuadro}
```
Revisar la hoja de vista previa: si un visema tiene pocos inliers (<20) o se ve torcido, escoger otro cuadro. No usar cuadros con risa o gestos extremos.

## Requisitos del video para un avatar nuevo
De frente, luz pareja, 10–20 s hablando con naturalidad (debe incluir “mamá”, “papá”, “oso”, “uva”, “sí”), sin manos frente a la cara, y unos segundos con un **parpadeo** si se quiere animar los ojos. Se necesita la **autorización escrita** de la persona para uso comercial de su imagen.
