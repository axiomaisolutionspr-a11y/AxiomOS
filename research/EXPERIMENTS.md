# Experimentos (hipótesis → comando → resultado → decisión)

## E1 (3-dic-2026) — ¿El medidor de desfase de boca encuentra desfases conocidos? (prompt §4.4 Lab C, §5.4)
- Hipótesis: si se atrasa o adelanta el audio k cuadros, el medidor debe moverse −k cuadros con el signo correcto.
- Comando: `python3 tools/avatar-qa/offset_test.py clip.mp4 --shifts -5 -2 -1 1 2 5` (la imagen no se toca).
- Resultado:

| Clip | Correlación boca/voz | Signo correcto | Dentro de ±1 cuadro | Error medio |
|---|---|---|---|---|
| Rolando, corpus con pausas (MuseTalk) | 0.48 | 5/6 (falla el +1) | **6/6** | 27 ms |
| Axira V5 | **0.07** | 5/6 (el +5 se lee **al revés**: +280 ms en vez de −200) | 5/6 | 80 ms |

- Decisión: el medidor sirve cuando la correlación es buena y es engañoso cuando no. **Cambio aplicado**: `audit.py`
  ya no acepta una lectura con correlación < 0.25 (queda NO_EVALUADO con el motivo). Con esto, V5 pasa de
  "boca a tiempo: PASS" a "NO_EVALUADO". Resolución del método: 1 cuadro (40 ms), con un sesgo de ~1 cuadro.
- Evidencia: `docs/avatar-engine/evidence/p0/desfases_artificiales_*.json`.

## E2 (3-dic-2026) — SyncNet como segundo medidor, en CPU
- Comando: `python3 tools/avatar-qa/syncnet_conf.py clip.mp4` (evaluador de LatentSync, pesos SyncNet + S3FD).
- Resultado: Rolando −3 cuadros (confianza 3.95); el mismo clip con el audio atrasado 2 cuadros: **−5** (detecta el
  cambio exacto y su signo). Axira V5 −2 (4.23); V6 −2 (4.29).
- Hallazgo: los dos medidores siguen bien los cambios relativos pero **no coinciden en el desfase absoluto**
  (Rolando: +40 ms el nuestro, −120 ms SyncNet). Sin un video humano real con su audio original no se sabe cuál
  acierta en lo absoluto. Confianzas de 4.0–4.3 están por debajo de lo típico de un video real (LatentSync descarta
  clips de entrenamiento con < 3; videos reales suelen estar bastante por encima de 5).
- Siguiente: medir con los dos una grabación real de Rolando **con su audio** para fijar el cero de cada medidor.

## E3 (3-dic-2026) — Inspector de tiempos (prompt §5.1)
- `tools/avatar-qa/inspect_media.py` + 6 pruebas con archivos sintéticos (limpio, audio 200 ms tarde, VFR, sin audio,
  44.1 kHz, archivo corrupto): 6/6.
- Sobre V5 y el corpus de Rolando: 25 fps constantes, audio arranca con el video (0 ms), diferencia de largo −3 y
  −40 ms. **No hay problema de timestamps**: el desfase no viene del contenedor ni del FPS.

## E4 (3-dic-2026) — Torso (respuesta a QA V6)
Ver `docs/avatar-engine/QA_V6_RESPUESTA.md`.

## E5 — GPU run on Vast.ai (2026-12-03) — no result, lessons only
- Machine: A100 PCIe 80 GB, Oklahoma (m:42607), $0.959/h, ~3 h 45 min billed (~$3.70). Destroyed.
- Failures: (1) LatentSync `mediapipe==0.10.11` not downloadable anymore → pin 0.10.14 + uv `--index-strategy unsafe-best-match`;
  (2) `huggingface-cli` gone in new hub → python `snapshot_download`; (3) flash-attn build skipped, Wan2.2 patched to SDPA;
  (4) killing a run mid-download left stale HF locks → second download hung at 0 % for hours → now `rm -rf .cache` + 1 h timeout.
- Process lessons: the cloud browser and the workspace cannot reach the instance (ERR_TUNNEL_CONNECTION_FAILED), so the user must upload and paste;
  long pastes get truncated → paste in ≤900-char chunks with `wc -c` checks; next time watch GPU % in the Vast console and stop early if 0 % for >20 min.

## E6 — GPU run on Vast.ai, Bulgaria A100 80 GB (2026-12-03) — first real results
- Fixes needed on top of v2: Wan2.2 needs `peft`; mediapipe ≤0.10.14 removed from PyPI → pin 0.10.15 and install with
  `uv pip --no-config --index-url https://pypi.org/simple` (uv on that image did not find it otherwise).
- SyncNet confidence (higher = better; >6 is good) / AV offset in frames:
  - Wan2.2-S2V-14B, 5 s from one photo: **8.10** / −6 (offset to check; may come from re-muxing the 5 s voice)
  - MuseTalk V5 (current): 4.22 / −2
  - LatentSync 1.6 (16.6 s voice over long body): **7.55** / 0 (re-measured locally on CPU from the CEO's zip)
  - Wan re-measured: 8.08 / −6; with its audio moved 240 ms earlier → **8.40 / 0** → Wan's output needs a fixed 240 ms audio correction.
  - Commercial gate (audit.py --mode comercial): LatentSync passes blur 1.34 (MuseTalk V5 fails at 1.08), seam, blinks, head; fails torso (the source body is frozen) and av_abs 72 ms (trim). Wan passes blur 1.75; torso meter reads 100 % still despite visible hand gestures → torso meter must be checked on Wan footage.
  - Visual: Wan = sharpest mouth, teeth, real hand gestures, but invents details (bracelet, loses sleeve logo). LatentSync = keeps our body video exactly, softer mouth with smaller openings.
  - Evidence: docs/avatar-engine/evidence/gpu_2026-12-03/
- Timing: Wan 48 min per 5 s clip (SDPA, offload) → $9.23/min; LatentSync < 4 min for 16.6 s incl. model load → ≈ $0.23/min.
- Outputs (in the CEO's resultados_gpu.zip): A_latentsync_axira.mp4, B_wan_5s.mp4, B_wan_5s_voz.mp4. Instance destroyed; ≈ $1.90 spent.
- Next: watch the videos side by side; replace InsightFace in LatentSync before any commercial use; try Wan at 480p / fewer steps / flash-attn to cut cost.

## E7 — Wan2.2-S2V cost reduction (2026-12-04, Vast A100 80GB PCIe Bulgaria m:158472, $1.088/h)
Same inputs/prompt/seed as E6. `--offload_model True --convert_model_dtype --infer_frames 80`, 20 steps.
| Run | Size | Video | Gen time | s per s of video | Cost/min (wall) | Cost/min (denoise only) | SyncNet raw → −0.24 s fix |
|---|---|---|---|---|---|---|---|
| A | 448×832 | 16.4 s | 1926 s | 117 | **$2.12** | $1.82 | 7.09/−6 → 7.07/0 |
| B | 704×1280 | 4.8 s | 1634 s | 340 | $6.16 | $5.52 | 7.96/−6 → **8.44/0** |
| E6 ref | 704×1280, 40 steps | 5 s | — | — | ~$9.2 (at $0.95/h) | — | 8.40/0 |
Findings: halving steps (40→20) kept sync (8.44 vs 8.40); dropping to 480p lowered sync to ~7.1 (below LatentSync 7.55).
Visual: identity, star sleeve logo, no bracelet, hand gestures consistent over 16 s at 480p. Step time 480p ≈ 19–21 s vs 720p ≈ 73 s.
Ops lessons: HF CDN read timeouts hung the download 20+ min (fixed with bounded retries, HF_HUB_DOWNLOAD_TIMEOUT=60);
Vast Cloud Sync to Drive needs the full Drive scope at OAuth time. Total machine time 2 h 42 min ≈ $2.95.
Evidence: docs/avatar-engine/evidence/gpu_2026-12-04/ (sync JSONs, tiempos.jsonl, frame sheets). Videos: CEO's Drive folder axiomai-wan-prueba-2026-12-04.
