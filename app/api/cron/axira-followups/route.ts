import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { runFollowUps } from "../../../lib/axira-followups.mjs";
import { sendWhatsAppText } from "../../../lib/whatsapp-send";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Llamado cada hora por Vercel Cron (vercel.json). Si CRON_SECRET existe,
// Vercel lo manda como Bearer y cualquier otra llamada se rechaza.
// Solo envía mensajes reales en producción; en Preview siempre es simulación,
// porque Preview comparte la base de datos y no debe escribirle a clientes.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  // Sin CRON_SECRET, una llamada externa solo podría adelantar seguimientos que ya
  // tocaban: la base impide repetir y las reglas de horario y ventana siguen aplicando.

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return NextResponse.json({ status: "sin_base" }, { status: 500 });

  const dryRun = process.env.VERCEL_ENV !== "production";
  try {
    const result = await runFollowUps({ sql: neon(databaseUrl), send: sendWhatsAppText, dryRun });
    console.info("axira_followups", result);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("axira_followups", { status: "error", error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
