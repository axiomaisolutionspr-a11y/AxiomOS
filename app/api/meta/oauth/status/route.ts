import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { hasValidSession } from "../../../../prospectos/meta-inbox/meta";
import { getMessengerPageToken, messengerTokenStatus, messengerWebhookStatus } from "../../../../lib/messenger-page-token.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shows which Messenger token is active, whether Meta accepts it and whether the page sends webhooks. Never returns the token.
export async function GET() {
  if (!(await hasValidSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const url = process.env.DATABASE_URL;
  const sql = url ? neon(url) : null;
  const status = await messengerTokenStatus(sql);
  const { token } = await getMessengerPageToken(sql);
  const webhook = status.valid ? await messengerWebhookStatus(token) : { subscribed: false, reason: "token_invalid" };
  return NextResponse.json({ ...status, webhook }, { headers: { "Cache-Control": "no-store" } });
}
