# Problemas conocidos (3-dic-2026)

| # | Problema | Prioridad | Causa | Camino |
|---|---|---|---|---|
| 1 | Expresión casi fija (cejas, sonrisa): 0.020 vs. 0.083–0.148 real | Alta | La biblioteca casi no tiene cejas levantadas ni sonrisas; la boca recuperada se elige por forma, no por emoción | Grabar con intención (preguntar, sonreír, enfatizar); o LivePortrait en GPU |
| 2 | Giro de cabeza (yaw) pobre | Alta | Deformación 2-D no gira en 3-D | Grabar mirando a los lados; o GPU |
| 3 | Axira: cara suave, gráficos y botón de "me gusta" de Facebook sobre el cuerpo | Alta | La única fuente de frente es una grabación de pantalla (cara de 184 px). Ya **no** está de lado (35° → 2°) | El archivo original del video de Axira, sin interfaz |
| 3b | ~~Axira: el cuerpo de 4 s va y vuelve en videos largos~~ **Resuelto en CPU** (v5, grafo de movimiento); queda el costo: ~9 s de CPU por cuadro (17 s ≈ 1 h) | Media | LivePortrait en CPU | `AXIOM_LONG_BODY=1` + caché; GPU para producción |
| 3c | Axira v5: boca más suave que en v4 (blur 1.08 vs 1.19) | Alta | MuseTalk en 256 px sobre un cuerpo de 720×1280 y sin bocas reales de ella (5 s de material) | 1–2 min de Axira hablando de frente; o LatentSync 512 px en GPU |
| 3d | El alineador ubicó "hoy" ~0.3 s tarde en una pregunta | Baja | Palabra corta al final de un tramo | La ceja se alarga un poco; revisar con más frases |
| 4 | p/b/m 0.86 (antes 0.91) | Media | Pocas bocas reales cerradas con pose parecida | Más grabación; leer frases con muchas p/b/m |
| 5 | Línea tenue de barbilla en algunos cuadros con la boca muy abierta | Media | La barbilla real elegida y la del cuerpo difieren | Deformación local (TPS) de la mandíbula — pendiente |
| 6 | Sin movimientos de mirada (sacadas) | Media | Falta material | Copiarlos de la biblioteca como los parpadeos |
| 7 | Manos, torso, caminar | Media | Necesita GPU o grabación | Prueba de ~$3–5 pendiente de autorización |
| 8 | Lento en CPU (≈10 min por 14 s) | Media | 2 núcleos | Caché de la biblioteca (ya); GPU para producción |
| 9 | Alineador de p/b/m falla en pistas con silencios largos (diálogos) | Media | Alinea todo el audio de una vez | Alinear por turno |
| 10 | Pesos de MuseTalk entrenados con HDTF | Legal | Licencias del conjunto | Revisión legal antes de vender |
| 11 | Pruebas en inglés, preguntas, alegría, videos largos, tiempo real | — | No hechas todavía | Siguiente ronda |
