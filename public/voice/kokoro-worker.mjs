// AxiomAI natural voice — runs Kokoro-82M (Apache 2.0) inside the browser, in a worker, from files
// served by our own site (/voice/*). No third-party service or CDN at runtime.
// Messages in:  { type: "init" } | { type: "synth", id, ids: number[], voice, speed }
// Messages out: { type: "ready", ep, loadMs } | { type: "audio", id, pcm: Float32Array, ms } | { type: "error", id?, error }

let ort = null, session = null, manifest = null;
const styles = new Map();
const CACHE = "axiomai-voice";

async function fetchCached(url, cache) {
  const hit = cache && (await cache.match(url));
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  try { await cache?.put(url, new Response(buf.slice(), { headers: { "content-type": "application/octet-stream" } })); } catch { /* storage full: keep going */ }
  return buf;
}

async function joinParts(group, cache) {
  const bufs = await Promise.all(group.parts.map(p => fetchCached(p.url, cache)));
  const total = bufs.reduce((a, b) => a + b.length, 0), out = new Uint8Array(total);
  let o = 0; for (const b of bufs) { out.set(b, o); o += b.length; }
  if (crypto?.subtle) {
    const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", out))].map(x => x.toString(16).padStart(2, "0")).join("");
    if (hex !== group.sha256) { try { await caches.delete(CACHE + ":" + manifest.version); } catch { /* ignore */ } throw new Error("archivo de voz dañado (sha256)"); }
  }
  return out;
}

async function init() {
  const t0 = performance.now();
  manifest = await (await fetch("/voice/manifest.json", { cache: "no-cache" })).json();
  let cache = null;
  try {
    cache = await caches.open(CACHE + ":" + manifest.version);
    for (const k of await caches.keys()) if (k.startsWith(CACHE + ":") && k !== CACHE + ":" + manifest.version) await caches.delete(k); // old versions
  } catch { cache = null; }
  ort = await import(manifest.ort);
  ort.env.wasm.wasmPaths = manifest.ortDir;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const [wasm, model] = await Promise.all([joinParts(manifest.wasm, cache), joinParts(manifest.model, cache)]);
  ort.env.wasm.wasmBinary = wasm.buffer;
  self.vocab = await (await fetch(manifest.vocab)).json();
  let ep = "wasm", firstError = "";
  if (self.navigator?.gpu) {
    try { session = await ort.InferenceSession.create(model, { executionProviders: ["webgpu", "wasm"] }); ep = "webgpu"; }
    catch (e) { session = null; firstError = String(e?.message || e); }
  }
  if (!session) {
    try { session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }); }
    catch (e) { throw new Error(String(e?.message || e) + (firstError ? " | webgpu: " + firstError : "")); }
  }
  postMessage({ type: "ready", ep, loadMs: Math.round(performance.now() - t0), vocab: self.vocab });
}

async function style(name) {
  if (!styles.has(name)) {
    const buf = await fetchCached(manifest.voices[name], null);
    styles.set(name, new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4));
  }
  return styles.get(name);
}

async function synth({ id, ids, voice, speed }) {
  const t0 = performance.now();
  const tok = ids.slice(0, 509), n = Math.max(1, tok.length);
  const st = await style(voice || "ef_dora");
  const out = await session.run({
    tokens: new ort.Tensor("int64", BigInt64Array.from([0, ...tok, 0].map(BigInt)), [1, n + 2]),
    style: new ort.Tensor("float32", st.slice((n - 1) * 256, n * 256), [1, 256]),
    speed: new ort.Tensor("float32", new Float32Array([speed || 1]), [1]),
  });
  const pcm = new Float32Array(out.audio.data);
  postMessage({ type: "audio", id, pcm, ms: Math.round(performance.now() - t0) }, [pcm.buffer]);
}

let ready = null;
self.onmessage = (e) => {
  const m = e.data || {};
  if (m.type === "init") { ready ||= init().catch(err => { ready = null; postMessage({ type: "error", error: String(err?.message || err) }); }); return; }
  if (m.type === "synth") {
    (ready || Promise.reject(new Error("no inicializado")))
      .then(() => synth(m))
      .catch(err => postMessage({ type: "error", id: m.id, error: String(err?.message || err) }));
  }
};
