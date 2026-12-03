# Configuraciones que funcionaron

## Rolando, oficina (3-dic-2026) — compuerta 9/9
- Entrada: `fuente.mp4` (cuerpo), audio `bil_rolando.wav` (voz clonada OpenVoice V2, 14.0 s).
- MuseTalk 1.5: `--retouch 1.0 --ref-mode closed --blend v3 --pause-close 1.0 --labial-close 0.85 --smooth 0.5` + `--text`.
- Bocas reales: biblioteca = `fuente.mp4` + dos grabaciones del 1-dic (1368 cuadros), `--switch 0.03
  --silence-switch 6 --open-w 4 --pose-w 1.5 --topk 60 --max-shape-err 0.06` + `--text`.
  Resultado: 59 saltos en 351 cuadros, error de forma 0.031, 11 bocas distintas en silencios.
- Conducta: `--seed 7 --head 1.0 --blinks 14 --breath 1.0`; plan en `evidence/plan_conducta_rolando.json`.
- Escenario: `composite.py … fondo_oficina.png` (blur 7, push 0.04, match 0.3, wrap 0.35).
- Tiempos (2 núcleos): MuseTalk ~5 min, bocas reales ~4.5 min (2 min con caché), conducta ~1 min,
  escenario ~2 min.
- Versiones: MuseTalk 1.5, mediapipe 0.10.x, silero-vad 6.3, OpenCV 5.0.0, Python 3.13.

## Lo que NO funcionó (no repetir)
- Biblioteca de solo 12 s: correlación 0.26, p/b/m 0.68.
- Costo de salto ×15 en silencio sin prohibir "seguir reproduciendo": la boca hablaba en la pausa.
- Mezclar en píxeles dos bocas decodificadas (versión anterior): boca doble y borrosa.

## Axira de frente (3-dic-2026) — compuerta 7/9 (las 2 fallas son de la fuente)
```bash
# 1) conductor: 4 s reales de Rolando con 3 parpadeos (17.8–21.8 s de la grabación A)
ffmpeg -ss 17.8 -t 4 -i ~/axiomai-studio/biblioteca/rolando/2026-12-01_a.mp4 -an -c:v libx264 -crf 16 drv.mp4
python3 tools/avatar-portrait/liveportrait_cpu.py --source assets/characters/axira/frontal_fuente.png --driving drv.mp4 --out tmp.mp4   # deja drv.pkl
python3 tools/avatar-portrait/tune_motion.py drv.pkl drv_ok.pkl --exp 0.45 --head 1.0 --eyes 1.8 --keep-blinks 1
python3 tools/avatar-portrait/liveportrait_cpu.py --source assets/characters/axira/frontal_fuente.png --driving drv_ok.pkl --out cuerpo.mp4  # --scale 2.8
# 2) boca, conducta y sincronía
python3 tools/avatar-neural/musetalk_cpu.py --video cuerpo.mp4 --audio voz.wav --out m.mp4 --text "…"
python3 tools/avatar-behavior/behavior.py --video m.mp4 --out b.mp4 --head 0.4 --blinks 0
python3 tools/avatar-qa/fix_av_offset.py b.mp4 final.mp4 --text "…"
```
Pesos de LivePortrait: `HF_HUB_DISABLE_XET=1` + `hf_hub_download("KlingTeam/LivePortrait", "liveportrait/...")`
(solo `base_models/*`, `retargeting_models/*` y `landmark.onnx`; **no** la carpeta `insightface/`).

## Axira v4 (3-dic-2026, tercer ciclo) — compuerta 7/9, de frente, expresiva
```bash
# movimiento de la propia Axira (1 min) y cuerpo desde un cuadro con labios cerrados (~18 min / 132 cuadros)
python3 tools/avatar-portrait/liveportrait_cpu.py --source frontal_fuente_v4.jpg --driving clip_axira.mp4 --out x.mp4 --template-only
python3 tools/avatar-portrait/tune_motion.py clip_axira.pkl ok.pkl --exp 0.6 --head 1.0 --eyes 1.8 --eyes-from drv_rolando.pkl --blink-at 2.2
python3 tools/avatar-portrait/liveportrait_cpu.py --source frontal_fuente_v4.jpg --driving ok.pkl --out cuerpo.mp4
# calibración de apertura con verdad de terreno (opcional; usada por mouth_retrieval --open-gain/--open-bias)
python3 tools/avatar-neural/musetalk_cpu.py --video clip_axira.mp4 --audio clip_axira.wav --out self.mp4 --text "…"
python3 tools/avatar-neural/calibrate_articulation.py --real clip_axira.mp4 --generated self.mp4 --out calib.json
# boca, conducta, sincronía, control relativo a la fuente
python3 tools/avatar-neural/musetalk_cpu.py --video cuerpo.mp4 --audio voz.wav --out m.mp4 --text "…"
python3 tools/avatar-behavior/behavior.py --video m.mp4 --out b.mp4 --head 0.3 --blinks 0
python3 tools/avatar-qa/fix_av_offset.py b.mp4 final.mp4 --text "…"
python3 tools/avatar-qa/audit.py final.mp4 --gate --ref-json auditoria_de_la_fuente.json
```
Nota: LivePortrait reduce la fuente a 1280 px de alto (`source_max_dim`); el cuerpo sale en 720×1280.

## Axira v5 (3-dic-2026, cuarto ciclo) — compuerta 8/9, cuerpo tan largo como la voz
```bash
# 1) su movimiento ya extraído: assets/characters/axira/movimiento_v4.pkl (132 cuadros del cuerpo v4)
python3 tools/avatar-portrait/extend_motion.py assets/characters/axira/movimiento_v4.pkl mov.pkl \
        --audio voz.wav --text "…" --plan-out plan.json            # --blink-depth 16 --brow 0.009 --seed 7
python3 tools/avatar-portrait/liveportrait_cpu.py --source assets/characters/axira/frontal_fuente_v4.jpg \
        --driving mov.pkl --out cuerpo.mp4                          # ≈ 8.8 s/cuadro en 2 núcleos
# 2) boca, conducta (sin parpadeos extra: ya vienen en el cuerpo), sincronía, control
python3 tools/avatar-neural/musetalk_cpu.py --video cuerpo.mp4 --audio voz.wav --out m.mp4 --retouch 0 --text "…"
python3 tools/avatar-behavior/behavior.py --video m.mp4 --out b.mp4 --head 0.3 --blinks 0
python3 tools/avatar-qa/fix_av_offset.py b.mp4 final.mp4 --text "…"
python3 tools/avatar-qa/audit.py final.mp4 --gate --ref-json docs/avatar-engine/evidence/auditoria_axira_real_video_nuevo.json
```
En la plataforma: `AXIOM_LONG_BODY=1 node tools/video-engine/render-video.mjs …` (Axira tiene `neural.longBody`).
