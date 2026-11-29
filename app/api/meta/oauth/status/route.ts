import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { hasValidSession } from "../../../../prospectos/meta-inbox/meta";
import { messengerTokenStatus } from "../../../../lib/messenger-page-token.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shows which Messenger token is active and whether Meta accepts it. Never returns the token.
export async function GET() {
  if (!(await hasValidSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const url = process.env.DATABASE_URL;
  const status = await messengerTokenStatus(url ? neon(url) : null);
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
