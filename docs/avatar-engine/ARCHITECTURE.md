# Arquitectura del motor (3-dic-2026)

```
guion/voz ──► Kokoro + OpenVoice (voz clonada) ──► audio.wav
                                               │
                                               ├─► Silero VAD (habla / silencio)        ─┐
                                               ├─► alineador propio (fonemas, p/b/m)    ─┤  "motor de voz"
                                               │                                         │
foto autorizada de frente ─► LivePortrait (CPU, sin InsightFace) movida por una grabación real ajustada
   (tune_motion.py: labios 0, ojos solo parpadeos, expresión 45 %) ─► "video cuerpo" de frente    (Axira)
video real de la persona (Rolando) o el "video cuerpo" ─► MuseTalk 1.5 (CPU) ─► FORMA de la boca por cuadro            │  "motor de labios"
                                               │                                         │
grabaciones reales (biblioteca) ─► mouth_retrieval.py: busca la boca REAL más parecida, ◄┘
                                   Viterbi (continuidad), alinea y mezcla la mitad baja
                                               │
                                               ▼
                         behavior.py: estados SPEAKING / PAUSE / LISTENING + TRANSITION
                           ├─ parpadeos REALES copiados de la biblioteca (solo ojos)      "motor facial/mirada"
                           ├─ asentimientos en el inicio de frase y en el énfasis         "motor de cabeza"
                           ├─ balanceo suave, hombros al 35 %, nada en el borde inferior  "motor corporal"
                           └─ respiración: inhalación 350 ms antes de cada frase          "reposo"
                                               │
                                               ▼
                         composite.py (escenario) ─► audit.py --gate (control de calidad)
```

## Archivos
| Archivo | Papel |
|---|---|
| `tools/avatar-neural/musetalk_cpu.py` | Forma de la boca desde el audio (MuseTalk 1.5, 256 px) |
| `tools/avatar-neural/mouth_retrieval.py` | **Nuevo.** Bocas reales por recuperación (Video Rewrite) |
| `tools/avatar-behavior/behavior.py` | **Nuevo.** Estados, parpadeo real, cabeza, hombros, respiración |
| `tools/avatar-portrait/liveportrait_cpu.py` | **Nuevo.** Anima una foto de frente con el movimiento de una grabación real (cabeza, parpadeo, cejas) |
| `tools/avatar-portrait/tune_motion.py` | **Nuevo.** Adapta el movimiento de una persona a otra: sin labios, solo parpadeos rápidos, expresión reducida |
| `tools/avatar-qa/fix_av_offset.py` | **Nuevo.** Corrige el desfase boca-voz medido (el audio nunca se mueve) |
| `tools/avatar-qa/audit.py` | **Nuevo.** Auditoría automática y compuerta de entrega (`--gate`) |
| `tools/avatar-neural/lipsync_metrics.py` | Sincronía: desfase, p/b/m, pausas, fuga, nariz |
| `tools/video-scenes/composite.py` | Persona sobre el escenario; ahora el largo es exactamente el del audio |
| `tools/video-engine/render-video.mjs` | `humanize()`: MuseTalk → bocas reales → conducta → auditoría |
| `app/lib/video-engine/characters.mjs` | `neural.library` por personaje |

## Por qué separado en capas
Cada capa puede fallar sin romper el video: si la biblioteca no tiene bocas parecidas (`shape_err > 0.06`)
se queda MuseTalk; si no hay parpadeos en la biblioteca, no se inventan; si una capa da error se usa el
clip anterior. Así se puede cambiar una capa (por ejemplo, MuseTalk por LatentSync en GPU) sin tocar las otras.

## Estados
| Estado | Cuándo | Qué hace |
|---|---|---|
| SPEAKING | VAD = habla | bocas consecutivas de la biblioteca (movimiento real), asentimiento al inicio de frase y en el énfasis |
| PAUSE | silencio < 1 s dentro del discurso | la cabeza se asienta, el parpadeo es probable al inicio |
| LISTENING / IDLE | silencio ≥ 1 s | UNA boca de reposo real (cerrada, ancha, no "u"), balanceo lento, asentimiento cada ~2.8 s, respiración |
| TRANSITION | 200 ms entre estados | rampas suaves (sin saltos) |
| THINKING / REACTING | — | **pendiente**: necesita expresiones (cejas, sonrisa) que la biblioteca actual casi no tiene |
