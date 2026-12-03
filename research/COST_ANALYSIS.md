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
