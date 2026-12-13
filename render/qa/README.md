# AxiomAI Video Studio — QA audiovisual (ciclo 1, 5-dic-2026)

Auditoría automática de cada video de avatar antes de entregarlo, y las correcciones que salieron de auditar
`Axira_720p_voz_PR.mp4` (17.08 s, 1080×1920, 25 fps, 427 cuadros).

## Componentes

| Archivo | Qué hace | Corre en |
|---|---|---|
| `qa/audit.py` | Mide por cuadro boca (apertura labial, jawOpen, mouthClose, sonrisa), parpadeos, nariz, dientes, cabeza; silencios (Silero VAD + energía); pausas con boca abierta o articulando; desfase voz↔boca. Escribe `report.json`, `frames.csv`, `av_plot.png`, `mouth_strip.mp4`. | CPU, ~17 s por 17 s de video |
| `qa/phonemes.py` | Alinea el guion con la voz (wav2vec2 español, CTC Viterbi), convierte letras→fonos→visemas con reglas del español caribeño y verifica el cierre de labios en /p/, /m/ y /b/ oclusiva, y el acercamiento en [β]. | CPU, ~1 min |
| `qa/segments.py` | `plan`: convierte las alertas en ventanas a re-renderizar. `splice`: reemplaza una ventana por su versión nueva con fundido de 3 cuadros, sin tocar el audio. | CPU |
| `worker/wan_generate.py` | Ejecuta `generate.py` de Wan2.2 añadiendo un prompt negativo (Wan no expone ese parámetro en S2V). | GPU box |
| `worker/run_job.py` | Ahora: prompt negativo, interpolación 16→25 fps antes de LatentSync, voz de entrega a 48 kHz, QA automático al final (`qa/` + resumen en `result.json`). | GPU box |

## Reproducir

```bash
python3 render/qa/audit.py VIDEO.mp4 --audio VOZ.wav --out qa_out
python3 render/qa/phonemes.py VOZ.wav --text "guion exacto" --frames qa_out/frames.csv --out qa_out
python3 render/qa/segments.py plan qa_out/report.json
python3 -m pytest render/tests -q          # 21 pruebas
```
Primera vez: `HF_HUB_DISABLE_XET=1` (descarga del modelo español ~1.2 GB de Hugging Face).

## Dependencias y licencias

| Componente | Uso | Licencia |
|---|---|---|
| MediaPipe Face Landmarker | landmarks + 52 blendshapes estilo ARKit | Apache-2.0 |
| Silero VAD | detección de voz | MIT |
| jonatasgrosman/wav2vec2-large-xlsr-53-spanish | alineación forzada | Apache-2.0 |
| faster-whisper (small) | transcripción cuando no hay guion | MIT |
| LatentSync 1.6 (ya en uso) | re-sincronía de boca | código Apache-2.0; pesos OpenRAIL++ (uso comercial con restricciones de uso) |
| Wan2.2-S2V-14B (ya en uso) | video base | Apache-2.0 |
| ffmpeg `minterpolate` | interpolación de movimiento | LGPL/GPL según build |

## Umbrales (primera calibración, un solo video)

`silence_db −40`, pausa mínima 0.20 s, ventana de relajación 0.12 s después de hablar y de anticipación 0.12 s
antes; boca abierta en pausa si apertura/ancho > 0.08; ciclo de articulación si oscila ≥ 0.05; cierre bilabial
si apertura ≤ 0.05; salto de nariz > 0.06 por cuadro tras quitar sonrisa y pose. Deben recalibrarse con más
videos y con revisión humana.

## Límites conocidos

- Las métricas vienen de landmarks 2D de MediaPipe: la apertura labial y la forma de la nariz tienen ruido de
  ~1–3 % por cuadro; por eso la nariz se evalúa después de quitar el efecto de sonrisa y pose.
- "Dientes visibles" = píxeles claros y poco saturados dentro del contorno interior de los labios; detecta saltos
  de expresión, no la geometría de cada diente.
- El cierre bilabial se mide con tolerancia de ±40 ms alrededor del fono alineado.
