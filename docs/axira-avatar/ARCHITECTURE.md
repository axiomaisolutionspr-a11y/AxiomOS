# Arquitectura

```
 Texto de la respuesta
        │
        ▼
 ┌──────────────┐  eventos: inicio de frase, palabra, fin   ┌──────────────────┐
 │ VoiceEngine  │ ─────────────────────────────────────────▶ │  LipSyncPlayer   │
 │ (BrowserVoice│                                            │  (reloj de boca) │
 │  hoy; Azure /│                                            │  fonética ES/EN  │
 │  Kokoro mañana)                                           └────────┬─────────┘
 └──────────────┘                                                     │ pesos por forma
                                                                      ▼
                         parámetros (config.ts)          ┌──────────────────────────┐
  panel /prospectos/avatar ──────────────────────────▶   │ PhotoVisemeRenderer      │
                                                         │ foto + parche de labios  │
                                                         │ suavizado + cabeza idle  │
                                                         └────────────┬─────────────┘
                                                                      ▼
                                                         AvatarCanvas (React) → canvas
```

## Capas y contratos (`types.ts`)
| Capa | Contrato | Implementación actual | Se puede cambiar por |
|---|---|---|---|
| Voz | `VoiceEngine.speak(text, opts, hooks)`, `cancel()`, `supported()` | `AutoVoice`: `AzureVoice` (visemas con reloj de audio, si hay llave) → `BrowserVoice` (gratis, local) | Azure Speech (eventos de visema con reloj de audio), Kokoro (Apache 2.0, servidor propio) |
| Fonética | `buildKeyframes(text, lang)` | reglas ES (fonética casi 1:1) y EN (ortografía común) | fonemas reales que entregue el motor de voz |
| Sincronía | `LipSyncPlayer.start / boundary / end / stop / sample` | reloj por frase + salto en cada palabra + velocidad aprendida | reloj de audio (`AudioContext.currentTime`) cuando la voz entregue audio |
| Render | `setSampler`, `setParams`, `attach` | `PhotoVisemeRenderer` (canvas 2D) | render 3D/blendshapes ARKit si se crea un avatar 3D |
| Configuración | `AvatarParams`, `resolveParams` | valores por defecto ← `manifest.params` ← ajustes del navegador | base de datos por cliente (multi-tenant) |
| Monitoreo | `RenderStats`, `SyncStats`, `probe()` | FPS, desfase por palabra, velocidad aprendida | envío a telemetría |
| Errores | modo `still` | si falla el canvas o las imágenes, se muestra la foto fija | — |

## Estados del avatar
`AxiraLive` maneja: **reposo** (idle), **escuchando**, **pensando**, **hablando**, **interrumpido** (el usuario toca el micrófono o escribe: `stop()` cierra la boca en ~55 ms) y **error** (mensaje en pantalla; la boca queda en reposo). La cabeza tiene un movimiento sutil que **no depende del audio** en todos los estados.

## Multi-avatar / multi-cliente
Cada avatar es una carpeta con `manifest.json` (id, tamaño, región de la boca, visemas y parámetros recomendados). El componente recibe `dir`; no hay nada específico de Axira en el código del motor. Para vender el módulo a un cliente: foto/video autorizado → constructor → carpeta nueva → `dir` distinto. La voz, idioma y personalidad vienen del producto que lo usa (Brain / Axira Asiste).

## Equipos lentos
- `prefers-reduced-motion` → sin movimiento de cabeza.
- 2 núcleos o menos → resolución de render 75 %.
- El panel permite bajar `quality` a 50 % y apagar la animación (foto fija).
