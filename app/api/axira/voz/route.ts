import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Voz de Axira desde el servidor. Dos opciones, las dos APAGADAS por defecto (cuestan por uso):
 * - AXIRA_TTS=telnyx: la voz CLONADA de Axira (la misma de las llamadas). Usa TELNYX_API_KEY y
 *   AXIRA_TTS_VOICE = id de la voz en Telnyx (p. ej. «Telnyx.Ultra.<id>», se ve en GET /v2/ai/tts/voices).
 * - AXIRA_TTS=openai: voz genérica de OpenAI.
 *
 * Nota anterior: Voz de Axira desde el servidor: suena igual en Chrome, iPhone, Android y Edge (la voz del navegador cambia
 * según el equipo). APAGADA por defecto: cuesta dinero por minuto, así que solo responde si en Vercel se pone
 * AXIRA_TTS=openai (usa la OPENAI_API_KEY que ya existe). Mientras esté apagada devuelve 404 y la web usa la voz
 * del navegador.
 */
const MAX_TEXT = 700;

async function telnyxVoice(text: string, en: boolean) {
  const voice = process.env.AXIRA_TTS_VOICE;
  if (!voice || !process.env.TELNYX_API_KEY) return NextResponse.json({ error: "voz del servidor apagada" }, { status: 404 });
  const response = await fetch("https://api.telnyx.com/v2/text-to-speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ voice, text, language: en ? "en-US" : "es-US", output_type: "binary_output", telnyx: { response_format: "mp3", sampling_rate: 24000 } }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response?.ok || !response.body) return NextResponse.json({ error: "no se pudo generar la voz" }, { status: 502 });
  return new Response(response.body, { headers: { "Content-Type": response.headers.get("content-type") || "audio/mpeg", "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (process.env.AXIRA_TTS === "telnyx") {
    const body = await request.json().catch(() => null) as { text?: unknown; lang?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.trim().slice(0, MAX_TEXT) : "";
    if (!text) return NextResponse.json({ error: "sin texto" }, { status: 400 });
    return telnyxVoice(text, body?.lang === "en");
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
