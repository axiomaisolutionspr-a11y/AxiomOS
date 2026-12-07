# Problemas comunes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Se ve la foto pero no se mueve la boca | Animación apagada en el panel, o el navegador no tiene voz | Panel → activar animación; probar otra voz/navegador |
| La boca termina antes o después que la voz | La voz no envía eventos de palabra (Chrome con voces de Google, Chrome Android) y aún no aprendió su velocidad | Hablar 2–3 frases (aprende); bajar *Largo de cada frase*; ajustar *Retraso* |
| La boca se ve exagerada | `maxOpen`/`intensity` altos | Bajar *Apertura máxima* a 0.7 |
| Movimiento brusco | Suavidad muy baja | Subir *Suavidad al abrir/cerrar* a 50/80 |
| Va lento en un teléfono viejo | CPU limitada | Bajar *Calidad* a 0.75; quitar movimiento de cabeza |
| No habla en el iPhone hasta tocar | iOS solo permite voz después de un toque | Ya se desbloquea con el toque que abre el panel (`unlockSpeech`) |
| Aparece la foto fija en vez del canvas | Falló la carga del `manifest.json` o de las imágenes | Revisar que exista `public/avatars/<id>/` y la consola |
| Se nota un borde alrededor de la boca | Avatar nuevo con mala alineación o luz distinta | Reconstruir con otro cuadro (ver FACIAL_LANDMARKS) |
| Con audio real, una palabra cae en otro sitio | El guion no coincide con lo que se dice (palabra cambiada, número leído distinto) | Corregir el guion; escribir números como se dicen si la voz los lee distinto |
| Con audio real, el inglés se desfasa en palabras raras | Palabra fuera del léxico (`en-lexicon.mjs`) | Agregar la palabra con su pronunciación al léxico |
| “Alineado … 0/N palabras” | Audio sin voz, muy bajo o con música fuerte | Usar una pista de voz limpia (sin música) para alinear; la música se mezcla después |
| El video exportado del panel no abre en un iPhone | El navegador grabó VP9/WebM (no tiene H.264) | Exportar desde Chrome de escritorio o usar el generador (`tools/avatar-video`), que siempre produce H.264 |
| No parpadea | El video fuente no tiene cuadros de parpadeo | Grabar video nuevo con parpadeos (limitación conocida) |
