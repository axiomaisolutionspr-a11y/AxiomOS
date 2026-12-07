# AxiomAI Video Studio — entrega QA V6 (3 dic 2026)

**Estado:** experimental. Ningún cambio remoto, producción, tokens ni cargos. Se inspeccionó AxiomOS/main y la rama correcta `feat/axira-avatar-engine` (commit observado `00b85ea0c6e6b29d98e6333e8f804bf833fd2ba5`). El video V5 se procesó localmente. No hay CUDA disponible aquí y no se cargaron pesos de modelos neuronales. V6 no es una nueva inferencia neuronal: es un experimento localizado de respiración 2D. No es candidato comercial.

## Archivos y reproducción
- `audit_video.py`: analizador reproducible por fotograma para el encuadre de Axira V5 (720x1280). Requiere Python, numpy, OpenCV y FFmpeg. `python audit_video.py ORIGINAL.mp4 --out resultados_v5`.
- `torso_experiment.py`: prototipo localizado en la camisa, con pulsos alrededor de inicios de frases documentados por Silero en el repositorio. `python torso_experiment.py ORIGINAL.mp4 EXPERIMENTO.mp4`. Mantiene el audio (stream copy), no sobreescribe el original. No crea manos ni postura 3D.
- `baseline.json`, `frames.csv`, `experiment/baseline.json`, `experiment/frames.csv`: mediciones reales de ambas versiones.
- `body_gate.py`: compuerta experimental de riesgo de congelamiento para el mismo encuadre. Umbral inicial de revisión: >=80% de transiciones con MAD <0.1. No es umbral fisiológico ni estándar industrial; calibrar contra grabaciones humanas equivalentes, cámaras fijas y regiones con textura. Una salida 0 no equivale a aprobación comercial. `python body_gate.py baseline.json` (V5/V6 exit 2). `python -m unittest -v test_body_gate.py`.
- `patch/`, `apply_qa.py`: parche separado para el avatar web antiguo de `main`, no para V5 neuronal. 14 pruebas unitarias ejecutadas del nuevo módulo; no se ejecutó integración React ni el build de AxiomOS. No ejecutar en la rama del generador sin revisar sus propios componentes. La utilidad exige rama local `qa/axira-*`, árbol limpio y hash exacto del archivo; por defecto es dry run. No hace commit, push ni despliegue. No resuelve la sincronía fonética completa.
- `CONTINUAR_CLAUDE.md`: instrucciones específicas para integrar mejoras en la rama correcta y evitar duplicación.

## Resultado
V5: 415 cuadros, 25 fps, 16.6 s, torso MAD 0.027161; 92.51% de transiciones del torso por debajo de 0.1. V6: MAD 0.04404; 87.20% por debajo de 0.1. Incremento de variación ≈62.2%, no porcentaje de realismo. Ambas versiones requieren revisión. La recodificación altera levemente los píxeles, por lo que la diferencia no se atribuye totalmente a la respiración. Audio codificado SHA256 de ambos: `53e1950fef0199b545ef4d764fba8469c62b5aca435ebb0ab7a722a7c25bdc54`. Duración de video 16.600, audio 16.597. No se midió desfase fonético. La métrica de MAD no distingue movimiento físico, ruido y compresión. Los intervalos de baja energía no son VAD.

## Hallazgos del repositorio
- `docs/avatar-engine/ARCHITECTURE.md`: LivePortrait + MuseTalk + recuperación de boca + conducta + auditoría.
- `docs/avatar-engine/evidence/auditoria_axira_v5.json`: blur_ratio 1.076, mínimo relativo 1.26, 8/9 contando dos pruebas no aplicables como exitosas; diferencia de duración A/V -3 ms, que NO es desfase labial.
- `app/lib/video-engine/characters.mjs`: Axira tiene `behavior: { head: 0.3, blinks: 0 }`; el movimiento de rostro se planifica en LivePortrait. No aumentar la cabeza sin medir; el torso precisa control independiente.
- `tools/avatar-behavior/behavior.py`: deformación 2D, peso decreciente hacia el borde inferior; no genera manos o articulación 3D. La caja móvil de hombros de audit.py no mide todo el torso.
- `tools/video-engine/render-video.mjs`: `humanize()` ignora el estado de salida de `audit.py --gate`, devuelve clip. Mantener fallback solo para preview, bloquear publicación comercial si faltan pruebas o hay fallos.
- `tools/avatar-portrait/extend_motion.py`: prolonga una plantilla facial con grafo de movimiento y mezcla de saltos; no crea nuevo movimiento corporal.

## Fuentes técnicas para la siguiente ronda
- EchoMimicV2: https://github.com/antgroup/echomimic_v2 (audio + referencia + condicionamiento de manos).
- Wan2.2 Animate: https://github.com/Wan-Video/Wan2.2 (animación desde video guía).
- Wan-Animate-2: https://github.com/Wan-Video/Wan-Animate-2 (investigar alternativa y requisitos reales).
- MimicMotion: https://github.com/Tencent/MimicMotion (pose guiada).
- MediaPipe Pose: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker (hombros, codos, muñecas, caderas; no asumir visibilidad).
- MFA: https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/workflows/alignment.html
- Web Speech boundary: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisUtterance/boundary_event
- MuseTalk: https://github.com/TMElyralab/MuseTalk
- LatentSync: https://github.com/bytedance/LatentSync

Verificar licencia exacta del código, pesos, modelos auxiliares y datos; no contratar servicios sin autorización.
