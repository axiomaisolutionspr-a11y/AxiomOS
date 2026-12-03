# Escenarios, cuerpo completo, gestos e interacción entre avatares (3-dic-2026)

Investigación completa con enlaces y fecha de consulta: `docs/video-engine/investigacion/cuerpo_completo_escenas.md`.

## Lo que ya funciona en nuestro CPU (gratis), probado
| Pieza | Herramienta | Licencia | Tiempo (2 núcleos) |
|---|---|---|---|
| Generar el escenario (oficina, hotel, calle del Viejo San Juan, taller, estudio) | `tools/video-scenes/gen_background.py` (Stable Diffusion 1.5 + LCM-LoRA, 6 pasos) | CreativeML OpenRAIL-M / OpenRAIL++ (uso comercial con restricciones de uso) | ~2.5 min por imagen 512×896 |
| Poner al avatar en el escenario | `tools/video-scenes/composite.py` (MediaPipe Selfie Multiclass + OpenCV) | Apache 2.0 | ~0.4 s por cuadro |
| Dos avatares en el mismo plano, con diálogo | `tools/video-scenes/composite_multi.py` | Apache 2.0 | ~0.6 s por cuadro |

Cómo: recorte de la persona por cuadro (suavizado en el tiempo, borde recogido para que no se vea la pared vieja), fondo desenfocado como un lente, acercamiento lento de cámara, color de la persona movido un poco hacia la luz del escenario y "light wrap" (la luz del fondo se cuela en los bordes de pelo y hombros).

**Memoria (8 GB):** el generador de fondos libera el modelo grande antes de decodificar; no correrlo a la vez que la boca neuronal.

### Diálogo entre avatares (interacción)
1. Guion por turnos → una pista de audio por persona, en silencio cuando no le toca (ejemplo en `/tmp/dl/plan.json`).
2. Cada persona se genera con su propia pista: en sus silencios la boca queda cerrada (escucha), con `musetalk_cpu.py --pause-close`.
3. `composite_multi.py` los pone en el mismo escenario (plano de dos) con la mezcla de audio.
Alternativa igual de válida y más barata: plano y contraplano (cortar a quien habla).
Es lo mismo que hace MultiTalk/InfiniteTalk (una pista por persona; la ausente = silencio = escucha), según su código.

## Lo que necesita GPU (y por eso todavía no está)
- **Caminar**: ningún modelo guiado solo por audio camina de forma fiable. La vía realista es grabar a la persona caminando y usar ese clip para guiar el movimiento (Wan2.2-Animate, MimicMotion, UniAnimate — Apache 2.0).
- **Gestos de manos y cuerpo al hablar**: StableAvatar, EchoMimic V3, InfiniteTalk, OmniAvatar, LongCat-Video-Avatar (Apache/MIT). Ninguno corre en CPU.
- **Reiluminar a la persona según el escenario**: IC-Light (código Apache, sobre SD 1.5) necesita GPU para video.
- **Dos personas generadas juntas en un plano** (con miradas y reacciones): MultiTalk, InfiniteTalk multi-persona, LongCat 1.6.
- Evitar por licencia: HunyuanVideo-Avatar (no vale en UE/Reino Unido/Corea, prohíbe usar resultados para mejorar otros modelos), Depth Anything V2 Base/Large, MatAnyone, LBM, BRIA RMBG (no comerciales). RobustVideoMatting es GPL-3.0.

### Costo estimado (cómputo puro, precios RunPod del 3-dic-2026; no activado)
| Opción | GPU | $/hora | Por clip de 10 s (estimado) |
|---|---|---|---|
| StableAvatar / MimicMotion | RTX 4090 | $0.89 | ~$0.08–0.13 |
| UniAnimate-DiT | A100 80GB | $2.09 | ~$0.21–0.30 |
| OmniAvatar 14B | A100 80GB | $2.09 | ~$0.73–1.05 |
| API OmniHuman-1.5 (fal) | — | $0.16/s | $1.60 |
| API Kling Avatar Standard (fal) | — | $0.056/s | $0.56 |
Prueba propuesta (requiere autorización): ~$3–5 en total (1 h RTX 4090 + 1 h A100).

## Qué grabar para que se vea real (recomendación derivada de lo que piden los modelos)
Fondo liso, luz suave, cámara fija, 25–30 fps, 1080p o más:
1. 1–2 min hablando con las manos visibles.
2. 30–60 s escuchando (asentir, boca cerrada).
3. Mirando 15–30° a izquierda y derecha (para cortes de diálogo).
4. Caminando hacia la cámara y de lado, cuerpo completo.
5. 10 s quieto; una foto nítida de cuerpo completo.
6. Consentimiento grabado.
Para Axira: su material actual es 480×576 y 5.6 s; con eso la boca y los gestos no pueden mejorar mucho más.
