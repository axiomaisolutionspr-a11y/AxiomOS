# Costos (3-dic-2026)

Fórmula del prompt maestro: costo/minuto = (cómputo + API + almacenamiento + transferencia + reintentos) / minutos
finales útiles. Se separan costos de desarrollo y recurrentes.

## Gastado hasta hoy: $0
Todo corrió en CPU de la sesión (2 núcleos). Tiempos medidos: LivePortrait ≈ 8.8 s por cuadro (17 s de cuerpo ≈ 62 min);
MuseTalk ≈ 1–3 s por cuadro según resolución de la fuente.

## Prueba de GPU autorizada por el CEO (3-dic-2026)
- Paquete: `lab/gpu/` (LatentSync 1.6 + Wan2.2-S2V-14B + SyncNet). Tope automático: 4 h.
- Precio público consultado: A100 80 GB desde $1.39/h, RTX 4090 desde $0.34/h, H100 desde $2.89/h (runpod.io/pricing).
- Estimado: **$5–7**, máximo ≈ $7 por el tope de 4 h; el disco del pod cobra aparte mientras exista (borrarlo al terminar).
- La cuenta y el pago los crea el CEO; desde esta sesión runpod.io no es alcanzable y no se manejan claves en el chat.

## Recurrente (estimado, se confirmará con la prueba)
Por escena de 10 s con cuerpo animado en GPU: unos $0.30–1.00. Se reemplaza por el número medido.

## Medido el 3-dic-2026 (noche)
- Render sin avatar (CPU, 2 núcleos): 68.3 s para 17.8 s de video 1080×1920 → 3.83 s de cómputo por s de video;
  ≈ $0.01/min a $0.00002 por núcleo-segundo (×3 por vistas previas y reintentos ≈ $0.03/min). Archivo ≈ 6.6 MB/min.
- Wan2.2-S2V-14B en A100 80 GB (Vast.ai, $0.954/h), SDPA sin flash-attn, 720×1280, offload: 72.6 s por paso,
  40 pasos por clip de 80 cuadros (5 s) → 48 min por 5 s → $9.23 por minuto. No es vendible así.
- Plan de lanzamiento, costos y precios sugeridos (Gratis/$19/$49/$99): doc "AxiomAI Video Studio — Plan de lanzamiento y costos".
