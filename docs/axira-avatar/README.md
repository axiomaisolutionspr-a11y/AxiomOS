# Axira Avatar Engine

Motor propio de AxiomAI para que un avatar con cara real hable con la boca sincronizada a su voz, sin deformar la cara, a costo $0 por minuto.

- **Producto:** módulo reutilizable para el CRM, la página web o la app de cualquier cliente (multi-avatar).
- **Estado:** versión 2.2 (reemplaza el motor de PR #146). Se prueba en Preview antes de publicarlo. Índice completo: [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md).
- **Costo de operación:** $0. Todo corre en el navegador del usuario (canvas 2D y la voz del propio navegador). Opcional: voz Azure con sincronía exacta usando el plan gratis F0 (ver [AZURE_SETUP.md](AZURE_SETUP.md)).

## Novedad v2.3: reloj del audio
Cuando hay audio real (locución, grabación, voz de servidor), el guion se alinea con el audio y la boca usa el audio como reloj: mediana 21 ms por palabra, sin deriva, boca cerrada en los silencios. Ver [AUDIO_CLOCK.md](AUDIO_CLOCK.md) y [VIDEO_GENERATOR.md](VIDEO_GENERATOR.md).

## Cómo funciona en una línea
Texto → **fonética con coarticulación** (keyframes de forma de boca) → **reloj de sincronía** (se alinea con la voz en cada frase y cada palabra) → **render** (foto fija + parche de labios y mandíbula mezclado suavemente; la nariz y los ojos nunca se redibujan).

## Dónde está cada cosa
| Pieza | Archivo |
|---|---|
| Contratos (interfaces) | `app/lib/avatar-engine/types.ts` |
| Fonética ES/EN → keyframes | `app/lib/avatar-engine/phonetics.mjs` |
| Reloj de sincronía | `app/lib/avatar-engine/lipsync-player.ts` |
| Render (foto + visemas) | `app/lib/avatar-engine/photo-renderer.ts` |
| Voz del navegador | `app/lib/avatar-engine/browser-voice.ts` |
| Voz Azure + selección automática | `app/lib/avatar-engine/azure-voice.ts`, `azure-visemes.mjs`, `app/api/avatar/speech-token/route.ts` |
| Forma hablada (números, precios, teléfonos, siglas) | `app/lib/avatar-engine/spoken.mjs` |
| Alineador audio + guion (reloj del audio) | `app/lib/avatar-engine/audio-align.mjs` |
| Voz con audio real (Web Audio) | `app/lib/avatar-engine/audio-voice.ts` |
| Léxico inglés | `app/lib/avatar-engine/en-lexicon.mjs` |
| Generador de videos MP4 / comparación | `tools/avatar-video/render.mjs`, `compare.mjs` |
| Banco de pruebas con verdad de terreno | `tools/avatar-align/` |
| Configuración y calibración | `app/lib/avatar-engine/config.ts` |
| Componente React | `app/components/avatar/AvatarCanvas.tsx` |
| Panel de calibración interno | `/prospectos/avatar` (protegido con el PIN del CRM) |
| Paquete del avatar Axira | `public/avatars/axira/` (`manifest.json` + imágenes) |
| Constructor de avatares | `tools/avatar-builder/build_face.py` |
| Pruebas | `tests/avatar-phonetics.test.mjs` y el script de QA descrito en `TEST_RESULTS.md` |

## Usarlo en otro producto
```tsx
import AvatarCanvas, { type AvatarHandle } from "@/app/components/avatar/AvatarCanvas";
import { AutoVoice } from "@/app/lib/avatar-engine/azure-voice"; // Azure si está configurado; si no, voz del navegador

const face = useRef<AvatarHandle>(null);
const voice = new AutoVoice();
voice.speak(texto, { lang: "es", rate: 1, chunkChars: 110 }, {
  onChunkStart: c => { face.current?.setVoice(voice.voiceName); face.current?.start(c, "es", 1); },
  onBoundary: i => face.current?.boundary(i),
  onTimedStart: (clock, keys) => face.current?.startTimed(clock, keys),
  onTimedKeys: keys => face.current?.setTimedKeys(keys),
  onChunkEnd: () => face.current?.end(),
  onDone: () => face.current?.stop(),
});
<AvatarCanvas ref={face} dir="/avatars/axira/" alt="Axira" />
```
Para otro avatar: crear su carpeta `public/avatars/<id>/` con el constructor (ver `FACIAL_LANDMARKS.md`) y pasar `dir="/avatars/<id>/"`.

## Documentos
- [ARCHITECTURE.md](ARCHITECTURE.md): capas y contratos.
- [RESEARCH.md](RESEARCH.md): auditoría, causas raíz y tecnologías evaluadas.
- [LIP_SYNC_ENGINE.md](LIP_SYNC_ENGINE.md): fonética, coarticulación y reloj.
- [FACIAL_LANDMARKS.md](FACIAL_LANDMARKS.md): cómo se construye un avatar sin deformar la nariz.
- [CALIBRATION.md](CALIBRATION.md): panel interno y parámetros.
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md): problemas comunes.
- [TEST_RESULTS.md](TEST_RESULTS.md): mediciones reales.
- [LICENSES.md](LICENSES.md): licencias y derechos de imagen.
- [CHANGELOG.md](CHANGELOG.md): historial y cómo revertir.
- [AUDIO_CLOCK.md](AUDIO_CLOCK.md): sincronía con el reloj del audio.
- [VIDEO_GENERATOR.md](VIDEO_GENERATOR.md): videos MP4 horizontales y verticales.
- [EXPERIMENTS.md](EXPERIMENTS.md): registro de experimentos reproducible.
- [COSTS.md](COSTS.md): costos por minuto y por clientes.
- [AZURE_SETUP.md](AZURE_SETUP.md): activar la voz precisa gratis.
