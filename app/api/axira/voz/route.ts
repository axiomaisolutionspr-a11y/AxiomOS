import { NextResponse } from "next/server";
import { clientIp, createLimiter, sameOrigin, VOZ_LIMITS } from "../../../lib/axira-voz-limit.mjs";

export const runtime = "nodejs";

/**
 * Voz de Axira desde el servidor. Dos opciones, las dos APAGADAS por defecto (cuestan por uso):
 * - AXIRA_TTS=telnyx: la voz CLONADA de Axira (la misma de las llamadas). Usa TELNYX_API_KEY y
 *   AXIRA_TTS_VOICE = id de la voz en Telnyx («Telnyx.Ultra.<id>», en Voice Design Lab). Si falta, se usa la voz
 *   del asistente TELNYX_AI_ASSISTANT_ID. Endpoint (docs Telnyx TTS REST, 10-dic-2026): POST /v2/text-to-speech/speech.
 *   Protegida: solo desde nuestras páginas, tope por IP (peticiones y letras) y texto corto.
 * - AXIRA_TTS=openai: voz genérica de OpenAI.
 *
 * Nota anterior: Voz de Axira desde el servidor: suena igual en Chrome, iPhone, Android y Edge (la voz del navegador cambia
 * según el equipo). APAGADA por defecto: cuesta dinero por minuto, así que solo responde si en Vercel se pone
 * AXIRA_TTS=openai (usa la OPENAI_API_KEY que ya existe). Mientras esté apagada devuelve 404 y la web usa la voz
 * del navegador.
 */
const MAX_TEXT = 700;

/** Voces de catálogo (NO clonadas) para escoger personajes de videos. Solo en QA/Preview, nunca en producción. */
const VOCES_PRUEBA = [
  "azure.es-PR-VictorNeural", "azure.es-PR-KarinaNeural", "azure.es-US-AlonsoNeural", "azure.es-MX-JorgeNeural",
  "azure.es-MX-CecilioNeural", "azure.es-MX-GerardoNeural", "azure.es-MX-LibertoNeural", "azure.es-CO-GonzaloNeural",
  "azure.es-DO-EmilioNeural", "azure.es-CU-ManuelNeural",
];

const limiter = createLimiter();
let assistantVoice: { id: string; at: number } | null = null;

/** Voz configurada en el asistente de Telnyx (la de las llamadas), si no se puso AXIRA_TTS_VOICE. Caché 10 min. */
async function voiceFromAssistant(): Promise<string | null> {
  const id = process.env.TELNYX_AI_ASSISTANT_ID;
  if (!id || !process.env.TELNYX_API_KEY) return null;
  if (assistantVoice && Date.now() - assistantVoice.at < 600_000) return assistantVoice.id;
  const r = await fetch(`https://api.telnyx.com/v2/ai/assistants/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}` }, signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!r?.ok) return null;
  const j = await r.json().catch(() => null) as { voice_settings?: { voice?: string }; data?: { voice_settings?: { voice?: string } } } | null;
  const v = j?.voice_settings?.voice || j?.data?.voice_settings?.voice;
  if (!v) return null;
  assistantVoice = { id: v, at: Date.now() };
  return v;
}

async function telnyxVoice(text: string, en: boolean, override?: string) {
  const voice = override || process.env.AXIRA_TTS_VOICE || await voiceFromAssistant();
  if (!voice || !process.env.TELNYX_API_KEY) return NextResponse.json({ error: "voz del servidor apagada" }, { status: 404 });
  const response = await fetch("https://api.telnyx.com/v2/text-to-speech/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ voice, text, output_type: "binary_output", ...(en ? { language: "en-US" } : {}) }),
    signal: AbortSignal.timeout(20000),
  }).catch((e: unknown) => { console.error("axira voz telnyx: sin respuesta", e instanceof Error ? e.message : e); return null; });
  if (!response?.ok || !response.body) {
    // Diagnóstico (sin claves): código y mensaje de Telnyx, para saber por qué no generó la voz.
    const detail = response ? (await response.text().catch(() => "")).slice(0, 500) : "sin respuesta (tiempo o red)";
    console.error("axira voz telnyx:", response?.status ?? 0, detail);
    return NextResponse.json({ error: "no se pudo generar la voz", telnyx_status: response?.status ?? 0, telnyx_error: detail }, { status: 502 });
  }
  return new Response(response.body, { headers: { "Content-Type": response.headers.get("content-type") || "audio/mpeg", "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (process.env.AXIRA_TTS === "telnyx") {
    if (!sameOrigin(request.headers)) return NextResponse.json({ error: "no permitido" }, { status: 403 });
    const body = await request.json().catch(() => null) as { text?: unknown; lang?: unknown; voz?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) return NextResponse.json({ error: "sin texto" }, { status: 400 });
    let override: string | undefined;
    if (typeof body?.voz === "string" && body.voz) {
      if (process.env.VERCEL_ENV === "production" || !VOCES_PRUEBA.includes(body.voz)) return NextResponse.json({ error: "voz no permitida" }, { status: 400 });
      override = body.voz;
    }
    if (text.length > VOZ_LIMITS.maxText) return NextResponse.json({ error: "texto muy largo" }, { status: 413 });
    const lim = limiter.take(clientIp(request.headers), text.length);
    if (!lim.ok) return NextResponse.json({ error: "demasiadas peticiones" }, { status: 429, headers: { "Retry-After": String(lim.retryAfter) } });
    return telnyxVoice(text, body?.lang === "en", override);
  }
  if (process.env.AXIRA_TTS !== "openai" || !process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: "voz del servidor apagada" }, { status: 404 });
  }
  const body = await request.json().catch(() => null) as { text?: unknown; lang?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, MAX_TEXT) : "";
  if (!text) return NextResponse.json({ error: "sin texto" }, { status: 400 });
  const en = body?.lang === "en";
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.AXIRA_TTS_MODEL || "gpt-4o-mini-tts",
      voice: process.env.AXIRA_TTS_VOICE || "coral",
      input: text,
      response_format: "mp3",
      instructions: en
        ? "Warm, friendly, professional female assistant from Puerto Rico. Natural pace, clear."
        : "Asistente virtual puertorriqueña: cálida, amable y profesional. Español de Puerto Rico, ritmo natural y claro. "
          + "La marca AxiomAI se pronuncia «Áxiom ei ái».",
    }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response?.ok || !response.body) return NextResponse.json({ error: "no se pudo generar la voz" }, { status: 502 });
  return new Response(response.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
