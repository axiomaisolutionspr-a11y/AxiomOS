# Investigación (3-dic-2026)

## Verificado en fuentes
- **Video Rewrite** (Bregler, Covell, Slaney; SIGGRAPH 1997): rehacer la boca de un video con fragmentos
  reales de la misma persona elegidos por el sonido. Base de `mouth_retrieval.py`.
- **Synthesizing Obama** (Suwajanakorn, Seitz, Kemelmacher-Shlizerman; SIGGRAPH 2017): forma de la boca
  desde el audio + textura de la boca tomada de cuadros reales candidatos; corrección de mandíbula.
- **MuseTalk** (arXiv 2410.10122): reconstrucción en espacio latente a 256 px; referencias de entrenamiento
  con otra boca (causa de la "fuga" ya resuelta en v3).
- **Silero VAD** (github.com/snakers4/silero-vad, MIT): detector de voz; usado en `audit.py`,
  `mouth_retrieval.py` y `behavior.py`.
- **MediaPipe Face Landmarker** (Apache 2.0): 478 puntos + 52 blendshapes + matriz de la cabeza.
- **EchoMimic V1/V2** (antgroup): código y pesos Apache 2.0; V2 anima medio cuerpo; probado por sus autores
  en A100/RTX 4090.
- **Audio2Face-3D** (NVIDIA, 2025): SDK MIT, entrenamiento Apache, modelos bajo NVIDIA Open Model License,
  "listo para uso comercial"; salida = poses faciales 3-D (necesita un avatar 3-D).
- **EMAGE** (PantoMatrix, CVPR 2024): gestos de cuerpo completo desde audio sobre SMPL-X/FLAME — esos
  modelos corporales tienen licencias no comerciales.
- **SyncNet** (joonson/syncnet_python): evaluador de sincronía; pesos del grupo VGG de Oxford. Wav2Lip,
  entrenado con LRS2, prohíbe uso comercial.
- **Hallo / Hallo2 / Hallo3** (Fudan): pesos MIT, pero incluyen InsightFace (no comercial), Hallo2 trae
  CodeFormer (no comercial) y Hallo3 se basa en CogVideoX.
- **Parpadeo**: 10–20/min en conversación y concentrado en pausas (Bentivoglio et al. 1997; Nakano et al.
  2009, "Synchronization of spontaneous eyeblinks while viewing video stories").
- **Movimiento de cabeza y habla** (Munhall et al. 2004, Psychological Science; Hadar et al. 1983).
- **Gestos y habla** (McNeill 1992, *Hand and Mind*): gestos "batuta" en el énfasis.

## Plataformas comerciales (solo lo público)
HeyGen, Synthesia, D-ID y Steve AI no publican su arquitectura. Lo verificable: Synthesia y HeyGen
graban a sus "avatares personales" 2–5 min frente a cámara (exigen grabación variada: exactamente lo que
nuestra recuperación necesita); HeyGen y OmniHuman publican generación de cabeza y gestos desde audio con
modelos grandes. **Conclusión propia**: los avatares "de estudio" de estas plataformas combinan grabación
real abundante con generación; por eso piden grabación, no una foto.

## Pruebas propias
Ver `TEST_RESULTS.md`. Ver además `docs/video-engine/investigacion/` (plataformas, cuerpo completo,
componentes y precios de GPU).
