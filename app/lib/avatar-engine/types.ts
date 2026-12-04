// Axira Avatar Engine — public contracts. Each layer can be swapped without touching the others:
//   VoiceEngine (who speaks)  →  LipSyncPlayer (when each mouth shape happens)  →  FaceRenderer (how it is drawn)

export type Lang = "es" | "en";

/** Avatar package published under /public/avatars/<id>/manifest.json */
export type AvatarManifest = {
  id: string;
  name: string;
  w: number;
  h: number;
  base: string;
  /** x, y, w, h of the lips + jaw patch inside the base image (the nose is never inside it). */
  mouthRegion: [number, number, number, number];
  visemes: Record<string, string>;
  /** Engine parameters recommended for this avatar (calibration panel can override them). */
  params?: Partial<AvatarParams>;
  poster?: string;
};

/** Tunable parameters (see docs/axira-avatar/CALIBRATION.md). */
export type AvatarParams = {
  enabled: boolean;
  /** 0..1 how much of each mouth shape is shown over the relaxed mouth. */
  intensity: number;
  /** 0..1 cap for the open "a" shape (reduces exaggeration). */
  maxOpen: number;
  /** ms time constant when the mouth opens / closes (smoothing). */
  attackMs: number;
  releaseMs: number;
  /** ms added to the mouth timeline (+ = mouth later than voice). */
  avOffsetMs: number;
  /** Speech rate passed to the voice (1 = normal). */
  speechRate: number;
  /** 0..1 subtle idle head motion. */
  headMotion: number;
  /** Max characters per utterance; shorter chunks resync more often on voices without word events. */
  chunkChars: number;
  /** Render scale (1 = full resolution, 0.75 = lighter). */
  quality: number;
  /** Show FPS / drift overlay. */
  debug: boolean;
};

export type SyncStats = { utterances: number; boundaries: number; lastDriftMs: number; maxDriftMs: number; learnedSpeed: number };
export type RenderStats = { fps: number; frameMs: number };

/** Anything that can speak text and report timing. */
export interface VoiceEngine {
  readonly id: string;
  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks): void;
  cancel(): void;
  supported(): boolean;
}

export type SpeechHooks = {
  onChunkStart?: (chunk: string) => void;
  onBoundary?: (charIndex: number) => void;
  onChunkEnd?: () => void;
  onDone?: () => void;
  onError?: (error: string) => void;
  /** Engines with real audio: playback started; `clock` returns the audio position in ms. */
  onTimedStart?: (clock: () => number, keys: TimedKeys) => void;
  /** Engines with real audio: updated timed keyframes (more of the audio was synthesized). */
  onTimedKeys?: (keys: TimedKeys) => void;
};

export type TimedKeys = { t: number; shape: string; w: number; index: number }[];
