import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Short-lived Azure Speech token for the avatar voice (precise lip sync with viseme events).
// The subscription key never leaves the server; the browser only gets a 10-minute token.
// With no AZURE_SPEECH_KEY / AZURE_SPEECH_REGION configured, the avatar uses the free browser voice.
// Intended for the Azure FREE tier (F0): when its monthly quota is used up Azure rejects the request
// (no charge) and the avatar falls back to the browser voice.

let cached: { token: string; until: number } | null = null;

function sameSite(req: NextRequest) {
  const host = req.headers.get("host") || "";
  const from = req.headers.get("origin") || req.headers.get("referer") || "";
  try { return !!host && new URL(from).host === host; } catch { return false; }
}

export async function GET(req: NextRequest) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  const headers = { "Cache-Control": "no-store" };
  if (!key || !region) return NextResponse.json({ enabled: false }, { headers });
  if (!sameSite(req)) return NextResponse.json({ enabled: false, error: "origin" }, { status: 403, headers });
  const voices = {
    es: process.env.AZURE_SPEECH_VOICE_ES || "es-PR-KarinaNeural",
    en: process.env.AZURE_SPEECH_VOICE_EN || "en-US-JennyNeural",
  };
  if (!cached || cached.until < Date.now()) {
    try {
      const r = await fetch(`https://${encodeURIComponent(region)}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
        method: "POST", headers: { "Ocp-Apim-Subscription-Key": key, "Content-Length": "0" }, cache: "no-store",
      });
      if (!r.ok) return NextResponse.json({ enabled: false, error: `azure_${r.status}` }, { headers });
      cached = { token: await r.text(), until: Date.now() + 8 * 60_000 };
    } catch {
      return NextResponse.json({ enabled: false, error: "azure_unreachable" }, { headers });
    }
  }
  return NextResponse.json({ enabled: true, token: cached.token, region, voices, expiresAt: cached.until }, { headers });
}
