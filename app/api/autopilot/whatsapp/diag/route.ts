// Diagnóstico temporal (solo Preview/QA) de la línea de WhatsApp 787-454-8757.
// GET            → estado del número en Telnyx (perfil de mensajes y funciones), sin datos secretos.
// GET ?send=1    → manda UN mensaje de prueba al número del dueño (787-232-0132), máximo 1 cada 10 minutos.
import { neonCatalogDb } from "../../../../lib/axira-catalog-store.js";
import { commercialOfferWriterDatabase } from "../../../../lib/commercial-identity";

const LINE = "+17874548757";
const OWNER = "+17872320132";

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const key = process.env.TELNYX_API_KEY_AUTOPILOT_QA?.trim();
  if (!key) return Response.json({ ok: false, reason: "no_key" });
  const h = { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" };
  const out: Record<string, unknown> = {};

  try {
    const r = await fetch(`https://api.telnyx.com/v2/phone_numbers?filter[phone_number]=${encodeURIComponent(LINE)}`, { headers: h });
    const j = await r.json() as { data?: Array<Record<string, unknown>> };
    const n = j.data?.[0];
    out.number = n ? { status: n.status, messaging_profile_id: n.messaging_profile_id, messaging_profile_name: n.messaging_profile_name, connection_name: n.connection_name } : { http: r.status };
    if (n?.id) {
      const m = await fetch(`https://api.telnyx.com/v2/phone_numbers/${n.id}/messaging`, { headers: h });
      const mj = await m.json() as { data?: Record<string, unknown>; errors?: unknown };
      out.messaging = mj.data ? { messaging_profile_id: mj.data.messaging_profile_id, features: mj.data.features, eligible_messaging_products: mj.data.eligible_messaging_products, messaging_product: mj.data.messaging_product } : { http: m.status, errors: mj.errors };
    }
    const get = async (path: string) => { const r = await fetch(`https://api.telnyx.com/v2${path}`, { headers: h }); return { http: r.status, body: await r.json().catch(() => null) }; };
    out.waNumber = await get(`/whatsapp/phone_numbers/${encodeURIComponent(LINE)}`);
    out.wabaNumbers = await get(`/whatsapp/business_accounts/1440385238270405/phone_numbers`);
    out.wabaNumbers2 = await get(`/whatsapp/business_accounts/c409b85c-dfda-48cc-8077-d6d35690d802/phone_numbers`);
    out.waba = await get(`/whatsapp/business_accounts/c409b85c-dfda-48cc-8077-d6d35690d802`);
    const prof = await get(`/messaging_profiles/4001a23c-ce56-46af-93e8-5f8ff8b418c9`) as { http: number; body: { data?: Record<string, unknown> } | null };
    out.profile = { http: prof.http, webhook_url: String(prof.body?.data?.webhook_url ?? "").replace(/bypass=[^&]+/, "bypass=***"), webhook_api_version: prof.body?.data?.webhook_api_version, enabled: prof.body?.data?.enabled };
    const mdr = await get(`/detail_records?filter[record_type]=messaging&filter[date_range]=today&page[size]=40&sort=-created_at`) as { http: number; body: { data?: Array<Record<string, unknown>>; errors?: unknown } | null };
    const tail = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-4);
    out.mdr = { http: mdr.http, errors: mdr.body?.errors, rows: (mdr.body?.data ?? []).map((r) => ({ at: r.created_at ?? r.sent_at, dir: r.direction, type: r.message_type ?? r.type, from: tail(r.from ?? r.cld), to: tail(r.to ?? r.cli), status: r.status, profile: r.profile_name ?? r.messaging_profile_id, err: r.errors ?? r.error_code })) };
    const firstIn = (mdr.body?.data ?? []).find((r) => r.direction === "inbound" && String(r.profile_name ?? "").startsWith("Autopilot"));
    if (firstIn) {
      const safe = Object.fromEntries(Object.entries(firstIn).filter(([k]) => !/secret|token|key/i.test(k)).map(([k, v]) => [k, typeof v === "string" && /^\+?\d{10,}$/.test(v) ? "***" + v.slice(-4) : v]));
      out.firstInbound = safe;
      const mid = (firstIn.message_id ?? firstIn.id) as string | undefined;
      if (mid) { const m = await get(`/messages/${mid}`) as { http: number; body: { data?: Record<string, unknown> } | null }; const d = m.body?.data ?? {}; out.inboundMessage = { http: m.http, webhook_url: d.webhook_url, webhook_failover_url: d.webhook_failover_url, type: d.type, direction: d.direction, received_at: d.received_at, errors: d.errors, keys: Object.keys(d) }; }
    }
    const wid = firstIn?.webhook_id as string | undefined;
    const trim = (x: unknown) => JSON.stringify(x ?? null).replace(/bypass=[A-Za-z0-9]+/g, "bypass=***").replace(/\+?1?\d{10}/g, (m) => "***" + m.slice(-4)).slice(0, 3000);
    if (wid) out.delivery = trim((await get(`/webhook_deliveries/${wid}`)).body);
    out.deliveries = trim((await get(`/webhook_deliveries?page[size]=6&filter[webhook][event_type]=message.received`)).body);
    out.wabaSettings = await get(`/whatsapp/business_accounts/c409b85c-dfda-48cc-8077-d6d35690d802/settings`);
  } catch (e) { out.numberError = e instanceof Error ? e.message : "unknown"; }

  if (new URL(request.url).searchParams.get("fixwebhook") === "1") {
    // Vercel Authentication protege los Preview: Telnyx recibía 401. Se usa el bypass de automatización
    // (VERCEL_AUTOMATION_BYPASS_SECRET) solo en la URL del webhook del perfil de WhatsApp de la demo. No se muestra el valor.
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!bypass) { out.fix = { ok: false, reason: "no_bypass_env" }; }
    else {
      const url = `https://autopilot-qa.axiomaisolutions.org/api/autopilot/whatsapp?x-vercel-protection-bypass=${encodeURIComponent(bypass)}`;
      const r = await fetch("https://api.telnyx.com/v2/messaging_profiles/4001a23c-ce56-46af-93e8-5f8ff8b418c9", { method: "PATCH", headers: h, body: JSON.stringify({ webhook_url: url }) });
      const j = await r.json().catch(() => null) as { data?: { webhook_url?: string }; errors?: unknown } | null;
      out.fix = { http: r.status, saved: j?.data?.webhook_url ? j.data.webhook_url.split("?")[0] + "?x-vercel-protection-bypass=***" : null, errors: j?.errors ?? null };
    }
  }
  if (new URL(request.url).searchParams.get("send") === "1") {
    const db = neonCatalogDb(commercialOfferWriterDatabase());
    const recent = db ? await db.run(
      `SELECT count(*)::int AS n FROM axiomos_commercial.autopilot_whatsapp_messages
       WHERE phone = $1 AND direction = 'outbound' AND occurred_at > now() - interval '10 minutes'`, ["17872320132"]) as Array<{ n: number }> : [];
    if ((recent[0]?.n ?? 0) > 0) { out.send = { skipped: "ya_se_envio_hace_poco" }; return Response.json(out); }
    const body = "Prueba de Axira (AxiomAI) desde la línea 787-454-8757. Puedes ignorar este mensaje.";
    const r = await fetch("https://api.telnyx.com/v2/messages/whatsapp", {
      method: "POST", headers: h,
      body: JSON.stringify({ from: LINE, to: OWNER, whatsapp_message: { type: "text", text: { body, preview_url: false } } }),
    });
    const j = await r.json().catch(() => null) as { data?: { id?: string }; errors?: Array<{ code?: string; title?: string; detail?: string }> } | null;
    out.send = { http: r.status, id: j?.data?.id ?? null, errors: j?.errors?.map((e) => ({ code: e.code, title: e.title, detail: e.detail })) ?? null };
    if (db && j?.data?.id) await db.run(
      `INSERT INTO axiomos_commercial.autopilot_whatsapp_messages (external_id, our_number, phone, direction, body, handled_by)
       VALUES ($1, '17874548757', '17872320132', 'outbound', $2, 'diag') ON CONFLICT (external_id) DO NOTHING`, [j.data.id, body]);
  }
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}
