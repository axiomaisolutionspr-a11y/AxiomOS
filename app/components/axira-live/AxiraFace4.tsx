"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { textToVisemes, timeAtChar, timelineDuration, visemeAt } from "../../lib/axira-visemes.mjs";
import type { AxiraFaceHandle } from "./AxiraFace";

/**
 * Axira 2.0 (v7) con cara deformable (7-dic-2026).
 *
 * La piel sale SIEMPRE de un solo cuadro real del video v7 (reposo.jpg). La boca no se pega encima: la cara se
 * deforma con una malla (la quijada baja de verdad) y solo el interior de la boca (dientes, lengua) sale de cuadros
 * reales del mismo video (boca.jpg). Así el tono de piel, la luz y la barbilla no brincan entre sonidos.
 * Los datos los genera scripts/axira2-face-v4.py a partir de «Axira 2.0 - v7.mp4».
 */
export const AXIRA_FACE4_DIR = "/axira/face/v4/";
export const AXIRA_FACE4_BASE = `${AXIRA_FACE4_DIR}reposo.jpg`;

type Cara = {
  w: number; h: number; vertices: number[][]; triangles: number[][]; inner: number[];
  innerUv: Record<string, number[][]>; atlas: [number, number]; disp: Record<string, number[][]>;
  blink: [number, number, number, number]; mouth: [number, number]; faceWidth: number;
};
export type FaceClip = { fps: number; keys: string[]; w: number[][] };
export type AxiraFace4Handle = AxiraFaceHandle & {
  /** Reproduce un audio grabado con sus pesos de boca cuadro por cuadro (el saludo real de v7). */
  playClip: (audio: HTMLAudioElement, clip: FaceClip) => void;
  /** Sigue un audio de voz (TTS del servidor): la boca va con el texto, estirado a lo que dura el audio. */
  follow: (audio: HTMLAudioElement, text: string, lang: "es" | "en") => void;
};

/** Cuánto se abre cada forma como máximo (la "a" real del video es muy abierta para una conversación). */
const GAIN: Record<string, number> = { mbp: 1, slight: 1, e: 0.9, i: 0.95, a: 0.72, a2: 0.85, o: 0.8, u: 0.9, f: 1 };
const OPEN: Record<string, number> = { mbp: 0, slight: 0.3, e: 0.55, i: 0.45, a: 1, a2: 0.85, o: 0.65, u: 0.45, f: 0.2 };
const SPEED_KEY = "axira-lipsync-speed";

const VS = `attribute vec2 aPos; attribute vec2 aUv; uniform vec2 uSize; uniform mat3 uM; varying vec2 vUv;
void main(){ vec3 p = uM * vec3(aPos, 1.0); vec2 c = p.xy / uSize * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); vUv = aUv; }`;
const FS = `precision mediump float; uniform sampler2D uTex; uniform float uAlpha; varying vec2 vUv;
void main(){ vec4 c = texture2D(uTex, vUv); gl_FragColor = vec4(c.rgb, c.a * uAlpha); }`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, bad) => { const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = bad; im.src = src; });
}

const AxiraFace4 = forwardRef<AxiraFace4Handle, { className?: string; onLevel?: (v: number) => void; alt: string; dir?: string }>(
  function AxiraFace4({ className, onLevel, alt, dir = AXIRA_FACE4_DIR }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);
    type Tl = ReturnType<typeof textToVisemes>;
    const run = useRef({
      mode: "idle" as "idle" | "text" | "clip" | "audio",
      tl: [] as Tl, t0: 0, startAt: 0, words: 0, offset: 0, speed: 1, ended: true, learned: 1,
      audio: null as HTMLAudioElement | null, clip: null as FaceClip | null, audioDur: 0,
    });

    useEffect(() => {
      try { const s = Number(localStorage.getItem(SPEED_KEY)); if (s > 0.5 && s < 2) run.current.learned = s; } catch { /* ignore */ }
    }, []);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let raf = 0, dead = false;
      const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      (async () => {
        const [cara, base, atlas, blink] = await Promise.all([
          fetch(`${dir}cara.json`).then(r => r.json() as Promise<Cara>),
          loadImage(`${dir}reposo.jpg`), loadImage(`${dir}boca.jpg`), loadImage(`${dir}parpadeo.png`),
        ]).catch(() => [null, null, null, null] as const);
        if (dead || !cara || !base || !atlas || !blink) return;
        const W = cara.w, H = cara.h;
        canvas.width = W; canvas.height = H;
        const gl = canvas.getContext("webgl", { alpha: false, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false });
        if (!gl) {
          // Sin WebGL: queda la foto real quieta (mejor que una boca rota).
          canvas.getContext("2d")?.drawImage(base, 0, 0, W, H);
          return;
        }
        const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
        const prog = gl.createProgram()!;
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        gl.useProgram(prog);
        const aPos = gl.getAttribLocation(prog, "aPos"), aUv = gl.getAttribLocation(prog, "aUv");
        const uSize = gl.getUniformLocation(prog, "uSize"), uM = gl.getUniformLocation(prog, "uM"), uAlpha = gl.getUniformLocation(prog, "uAlpha");
        gl.uniform2f(uSize, W, H);
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const tex = (im: HTMLImageElement) => {
          const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
          for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          return t;
        };
        const tBase = tex(base), tAtlas = tex(atlas), tBlink = tex(blink);

        const n = cara.vertices.length;
        const V = new Float32Array(cara.vertices.flat());
        const keys = Object.keys(cara.disp);
        const D: Record<string, Float32Array> = {};
        for (const k of keys) D[k] = new Float32Array(cara.disp[k].flat());
        const uvFace = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) { uvFace[2 * i] = V[2 * i] / W; uvFace[2 * i + 1] = V[2 * i + 1] / H; }
        const idx = new Uint16Array(cara.triangles.flat());
        const buf = () => gl.createBuffer()!;
        const bPos = buf(), bUv = buf(), bIdx = buf(), bFanPos = buf(), bFanUv = buf(), bQuad = buf(), bQuadUv = buf();
        gl.bindBuffer(gl.ARRAY_BUFFER, bUv); gl.bufferData(gl.ARRAY_BUFFER, uvFace, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        const [bx, by, bw, bh] = cara.blink;
        gl.bindBuffer(gl.ARRAY_BUFFER, bQuad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([bx, by, bx + bw, by, bx, by + bh, bx + bw, by + bh]), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, bQuadUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        const nIn = cara.inner.length;
        const fanUv: Record<string, Float32Array> = {};
        const [aw, ah] = cara.atlas;
        for (const k of keys) {
          const uv = cara.innerUv[k]; const f = new Float32Array((nIn + 2) * 2);
          let cx = 0, cy = 0; for (const [x, y] of uv) { cx += x / nIn; cy += y / nIn; }
          f[0] = cx / aw; f[1] = cy / ah;
          for (let j = 0; j <= nIn; j++) { const [x, y] = uv[j % nIn]; f[2 + 2 * j] = x / aw; f[3 + 2 * j] = y / ah; }
          fanUv[k] = f;
        }
        const pos = new Float32Array(n * 2), fanPos = new Float32Array((nIn + 2) * 2);
        const w: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]));
        const target: Record<string, number> = { ...w };
        const attrib = (b: WebGLBuffer, loc: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); };
        const mo = { nod: 0, nextBlink: 0, last: performance.now() };

        const targets = (now: number) => {
          for (const k of keys) target[k] = 0;
          const r = run.current;
          const one = (v: string, s = 1) => { if (v in target) target[v] = Math.max(target[v], (GAIN[v] ?? 1) * s); };
          if (r.mode === "clip" && r.audio && r.clip) {
            const a = r.audio;
            if (a.ended) { r.mode = "idle"; return; }
            const f = a.currentTime * r.clip.fps, i = Math.floor(f), t = f - i;
            const A = r.clip.w[Math.min(i, r.clip.w.length - 1)], B = r.clip.w[Math.min(i + 1, r.clip.w.length - 1)];
            if (!A || !B) return;
            r.clip.keys.forEach((k, j) => { if (k in target) target[k] = Math.min(1.1, (A[j] * (1 - t) + B[j] * t) * 1.3); });
            return;
          }
          if (r.mode === "audio" && r.audio) {
            const a = r.audio;
            if (a.ended) { r.mode = "idle"; return; }
            if (a.paused) return;
            const total = timelineDuration(r.tl), dur = a.duration && isFinite(a.duration) ? a.duration * 1000 : 0;
            const pos = dur ? (a.currentTime * 1000) / dur * total : a.currentTime * 1000;
            one(visemeAt(r.tl, pos)); one("s", 0.25);
            return;
          }
          if (r.mode === "text") {
            const pos = r.offset + (now - r.t0) * r.speed;
            const total = timelineDuration(r.tl);
            if (pos < total) { one(visemeAt(r.tl, pos)); one("s", 0.25); } // habla con una sonrisa leve, como en el video
            else if (!r.ended) one(Math.floor(now / 150) % 3 === 0 ? "e" : "slight", 0.7); // la voz sigue: habla suave
            else r.mode = "idle";
          }
        };

        const draw = () => {
          raf = requestAnimationFrame(draw);
          const now = performance.now();
          const dt = Math.min(80, now - mo.last); mo.last = now;
          targets(now);
          // Suavizado: abrir ~45 ms, cerrar ~35 ms; m/b/p cierra rápido (los labios se juntan de golpe).
          let open = 0;
          for (const k of keys) {
            const tau = k === "mbp" ? 28 : target[k] > w[k] ? 45 : 35;
            w[k] += (target[k] - w[k]) * (1 - Math.exp(-dt / tau));
            if (w[k] < 0.002) w[k] = 0;
            open += w[k] * (OPEN[k] ?? 0.4);
          }
          for (let i = 0; i < 2 * n; i++) { let s = V[i]; for (const k of keys) if (w[k]) s += D[k][i] * w[k]; pos[i] = s; }

          // Movimiento natural de cabeza: vaivén y respiración; asiente apenas al hablar.
          let M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
          if (!reduced) {
            const t = now / 1000, talking = run.current.mode !== "idle";
            mo.nod += ((talking ? Math.min(1, open) : 0) - mo.nod) * 0.06;
            const dx = Math.sin(t * 0.55) * 2.2 + Math.sin(t * 1.63) * 0.7;
            const dy = Math.sin(t * 0.42) * 1.4 + mo.nod * 2.2 + (talking ? Math.sin(t * 2.3) * 0.6 : 0);
            const rot = Math.sin(t * 0.31) * 0.004 + (talking ? Math.sin(t * 1.1) * 0.003 : 0);
            const sc = 1.035 + Math.sin(t * 1.15) * 0.002;
            const cx = W / 2, cy = H * 0.42, c = Math.cos(rot) * sc, s = Math.sin(rot) * sc;
            // p' = R·S·(p - C) + C + d   (columnas, como pide WebGL)
            M = [c, s, 0, -s, c, 0, cx + dx - (c * cx - s * cy), cy + dy - (s * cx + c * cy), 1];
          }
          gl.uniformMatrix3fv(uM, false, new Float32Array(M));
          gl.viewport(0, 0, W, H);
          gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);

          // 1) Interior de la boca: abanico dentro del borde interior de los labios, mezcla de las 2 formas con más peso.
          const top = keys.filter(k => w[k] > 0.02).sort((a, b) => w[b] - w[a]).slice(0, 2);
          if (top.length) {
            let cx = 0, cy = 0;
            for (const v of cara.inner) { cx += pos[2 * v] / nIn; cy += pos[2 * v + 1] / nIn; }
            fanPos[0] = cx; fanPos[1] = cy;
            for (let j = 0; j <= nIn; j++) { const v = cara.inner[j % nIn]; fanPos[2 + 2 * j] = pos[2 * v]; fanPos[3 + 2 * j] = pos[2 * v + 1]; }
            gl.bindBuffer(gl.ARRAY_BUFFER, bFanPos); gl.bufferData(gl.ARRAY_BUFFER, fanPos, gl.DYNAMIC_DRAW);
            gl.bindTexture(gl.TEXTURE_2D, tAtlas);
            const tot = top.reduce((s, k) => s + w[k], 0);
            top.forEach((k, j) => {
              attrib(bFanPos, aPos);
              gl.bindBuffer(gl.ARRAY_BUFFER, bFanUv); gl.bufferData(gl.ARRAY_BUFFER, fanUv[k], gl.DYNAMIC_DRAW);
              gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
              gl.uniform1f(uAlpha, j === 0 ? 1 : w[k] / tot);
              gl.drawArrays(gl.TRIANGLE_FAN, 0, nIn + 2);
            });
          }
          // 2) La cara (un solo cuadro real) deformada por la malla; la boca es un hueco en la malla.
          gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
          attrib(bPos, aPos); attrib(bUv, aUv);
          gl.bindTexture(gl.TEXTURE_2D, tBase); gl.uniform1f(uAlpha, 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx);
          gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
          // 3) Parpadeo real cada 2.5–6 s (~170 ms, a veces doble).
          if (!mo.nextBlink) mo.nextBlink = now + 1500 + Math.random() * 3000;
          const since = now - mo.nextBlink;
          if (since > 0) {
            const a = since < 60 ? since / 60 : since < 100 ? 1 : since < 170 ? 1 - (since - 100) / 70 : 0;
            if (a > 0) {
              attrib(bQuad, aPos); attrib(bQuadUv, aUv);
              gl.bindTexture(gl.TEXTURE_2D, tBlink); gl.uniform1f(uAlpha, a);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            if (since >= 170) mo.nextBlink = now + (Math.random() < 0.15 ? 180 : 2500 + Math.random() * 3500);
          }
          levelCb.current?.(Math.min(1, open));
        };
        raf = requestAnimationFrame(draw);
      })();
      return () => { dead = true; cancelAnimationFrame(raf); };
    }, [dir]);

    useImperativeHandle(ref, () => ({
      start(text, lang, rate) {
        const r = run.current;
        r.tl = textToVisemes(text, lang);
        r.t0 = performance.now(); r.startAt = r.t0; r.words = 0; r.offset = 0; r.speed = r.learned * (rate || 1); r.ended = false; r.mode = "text";
      },
      boundary(charIndex) {
        const r = run.current;
        if (r.mode !== "text") return;
        const now = performance.now();
        const target = timeAtChar(r.tl, charIndex);
        const elapsed = now - r.startAt;
        const rate = r.speed / r.learned || 1;
        if (elapsed > 400 && target > 200) {
          const measured = target / elapsed / rate;
          if (measured > 0.5 && measured < 2.2) { r.learned = r.learned * 0.75 + measured * 0.25; r.speed = r.learned * rate; }
        }
        r.words++;
        r.offset = target; r.t0 = now;
      },
      end() {
        const r = run.current;
        if (r.mode !== "text") return;
        const total = performance.now() - r.startAt;
        if (r.words === 0 && total > 700) {
          const measured = timelineDuration(r.tl) / total / ((r.speed / r.learned) || 1);
          if (measured > 0.5 && measured < 2.2) r.learned = r.learned * 0.6 + measured * 0.4;
        }
        try { localStorage.setItem(SPEED_KEY, r.learned.toFixed(3)); } catch { /* ignore */ }
        r.ended = true; r.mode = "idle";
      },
      stop() { const r = run.current; r.ended = true; r.mode = "idle"; r.audio = null; },
      playClip(audio, clip) { const r = run.current; r.audio = audio; r.clip = clip; r.mode = "clip"; },
      follow(audio, text, lang) { const r = run.current; r.audio = audio; r.tl = textToVisemes(text, lang); r.mode = "audio"; },
    }), []);

    // Mientras carga se ve la foto de reposo (misma imagen que la malla), así no hay parpadeo negro.
    return <canvas ref={canvasRef} className={className} width={840} height={760} role="img" aria-label={alt}
      style={{ backgroundImage: `url(${dir}reposo.jpg)`, backgroundSize: "cover", backgroundPosition: "50% 50%" }} />;
  },
);

export default AxiraFace4;
