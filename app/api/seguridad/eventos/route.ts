import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyBridge } from "../../../lib/security/bridge-auth.mjs";
import { ingestRealEvent, securitySchemaReady, StoreError } from "../../../lib/security/store.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;
const noStore = { "Cache-Control": "no-store" };

// Recibe los eventos del puente local (junto a las cámaras). Solo acepta eventos firmados con SECURITY_BRIDGE_SECRET.
export async function POST(request: NextRequest) {
  const secret = process.env.SECURITY_BRIDGE_SECRET;
  if (!secret || !process.env.DATABASE_URL) return NextResponse.json({ ok: false, error: "No configurado" }, { status: 503, headers: noStore });
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY) return NextResponse.json({ ok: false, error: "Demasiado grande" }, { status: 413, headers: noStore });
  const valid = verifyBridge({ rawBody, signature: request.headers.get(SIGNATURE_HEADER), timestamp: request.headers.get(TIMESTAMP_HEADER), secret });
  if (!valid) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401, headers: noStore });

  let body: { siteId?: string; deviceId?: string; type?: string; ts?: string; confidence?: number; source?: string; raw?: unknown };
  try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ ok: false, error: "JSON inválido" }, { status: 400, headers: noStore }); }

  const sql = neon(process.env.DATABASE_URL);
  const q = async (text: string, params: unknown[] = []) => (await sql.query(text, params)) as Record<string, unknown>[];
  try {
    if (!(await securitySchemaReady(q))) return NextResponse.json({ ok: false, error: "Falta aplicar la migración de seguridad" }, { status: 503, headers: noStore });
    const r = await ingestRealEvent(q, { siteId: body.siteId, deviceId: body.deviceId, type: body.type, ts: body.ts, confidence: body.confidence, source: body.source, raw: body.raw });
    return NextResponse.json({ ok: true, action: r.action, incidentId: r.incident?.id ?? null, priority: r.incident?.priority ?? null, alerts: r.alerts.map(a => a.status) }, { headers: noStore });
  } catch (e) {
    if (e instanceof StoreError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status, headers: noStore });
    console.error("security_event_error", { type: body.type });
    return NextResponse.json({ ok: false, error: "Error interno" }, { status: 500, headers: noStore });
  }
}

// Estado público mínimo (sin datos ni secretos): para que el puente compruebe que llega.
export async function GET() {
  return NextResponse.json({ ok: true, service: "axiomai-security-events", configured: Boolean(process.env.SECURITY_BRIDGE_SECRET) }, { headers: noStore });
}
