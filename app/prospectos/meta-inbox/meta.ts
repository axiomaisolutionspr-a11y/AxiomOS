import "server-only";
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { getInstagramAccessToken } from "../../lib/instagram-token.mjs";
import { graphErrorSummary, parseConversations } from "../../lib/meta-inbox.mjs";

export const FB_VERSION = process.env.META_GRAPH_API_VERSION || "v25.0";
export const IG_VERSION = "v26.0";

export async function hasValidSession() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}

export async function instagramToken() {
  const url = process.env.DATABASE_URL;
  return getInstagramAccessToken(url ? neon(url) : null);
}

export function pageToken() {
  return process.env.META_PAGE_ACCESS_TOKEN?.trim() || null;
}

type GraphRead = { ok: true; data: Record<string, any> } | { ok: false };
type InboxLoadError = "configuration" | "account_read" | "conversations_read";

async function graphGet(url: URL, token: string): Promise<GraphRead> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch {
    console.warn("META_INBOX_GRAPH_READ_TRANSPORT_FAILED", { host: url.host });
    return { ok: false };
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object" || payload.error) {
    console.warn("META_INBOX_GRAPH_READ_FAILED", { host: url.host, ...graphErrorSummary(payload, response.status) });
    return { ok: false };
  }
  return { ok: true, data: payload as Record<string, any> };
}

export type Asset = { channel: "instagram" | "messenger"; id: string; name: string; handle?: string; picture?: string };
export type InboxMessage = { id: string; text: string; at: string | null; fromBusiness: boolean };
export type Conversation = { id: string; updatedAt: string | null; customerId: string | null; customerName: string; messages: InboxMessage[] };

export async function loadInstagram(): Promise<{ asset: Asset | null; conversations: Conversation[]; error?: InboxLoadError }> {
  const token = await instagramToken();
  if (!token) return { asset: null, conversations: [], error: "configuration" };
  const meUrl = new URL(`https://graph.instagram.com/${IG_VERSION}/me`);
  meUrl.searchParams.set("fields", "user_id,username,name,profile_picture_url");
  const meResult = await graphGet(meUrl, token);
  if (!meResult.ok) return { asset: null, conversations: [], error: "account_read" };
  const me = meResult.data;
  const ownIds = [me.user_id, me.id, process.env.META_INSTAGRAM_ACCOUNT_ID].filter(Boolean).map(String);
  const asset: Asset = { channel: "instagram", id: String(me.user_id || me.id), name: String(me.name || me.username || "Instagram"), handle: me.username ? `@${me.username}` : undefined, picture: me.profile_picture_url };
  const convUrl = new URL(`https://graph.instagram.com/${IG_VERSION}/me/conversations`);
  convUrl.searchParams.set("platform", "instagram");
  convUrl.searchParams.set("fields", "id,updated_time,participants,messages.limit(8){id,created_time,from,message}");
  convUrl.searchParams.set("limit", "15");
  const convResult = await graphGet(convUrl, token);
  if (!convResult.ok || !Array.isArray(convResult.data.data)) {
    return { asset, conversations: [], error: "conversations_read" };
  }
  return { asset, conversations: parseConversations(convResult.data, ownIds) as Conversation[] };
}

export async function loadMessenger(): Promise<{ asset: Asset | null; conversations: Conversation[]; error?: InboxLoadError; source?: "crm_history" }> {
  const token = pageToken();
  const pageId = process.env.META_PAGE_ID?.trim();
  if (!token || !pageId) return { asset: null, conversations: [], error: "configuration" };
  const pageUrl = new URL(`https://graph.facebook.com/${FB_VERSION}/${encodeURIComponent(pageId)}`);
  pageUrl.searchParams.set("fields", "id,name,picture{url}");
  const pageResult = await graphGet(pageUrl, token);
  if (!pageResult.ok) return { asset: null, conversations: [], error: "account_read" };
  const page = pageResult.data;
  const asset: Asset = { channel: "messenger", id: String(page.id), name: String(page.name || "Facebook Page"), picture: page.picture?.data?.url };
  const convUrl = new URL(`https://graph.facebook.com/${FB_VERSION}/${encodeURIComponent(pageId)}/conversations`);
  convUrl.searchParams.set("platform", "messenger");
  convUrl.searchParams.set("fields", "id,updated_time,participants,messages.limit(8){id,created_time,from,message}");
  convUrl.searchParams.set("limit", "15");
  const convResult = await graphGet(convUrl, token);
  if (!convResult.ok || !Array.isArray(convResult.data.data)) {
    // QA fallback uses real, previously received CRM history; never synthetic messages.
    if (process.env.MESSENGER_QA_CONTACT_ID && process.env.DATABASE_URL) {
      const customerId = process.env.MESSENGER_QA_CONTACT_ID.trim();
      if (/^\\d{5,40}$/.test(customerId)) {
        try {
          const sql = neon(process.env.DATABASE_URL);
          const rows = await sql`SELECT id::text, crm_notes, last_seen_at FROM prospects WHERE prospect_key = ${"social:messenger:" + customerId} LIMIT 1`;
          const row = rows[0];
          if (row) {
            const notes = String(row.crm_notes || "");
            const entries = notes.split("SOCIAL / AXIOMOS BRAIN — MENSAJE ENTRANTE").filter((entry) => entry.includes("Mensaje del prospecto:"));
            const messages: InboxMessage[] = [];
            entries.slice(-4).forEach((entry, index) => {
              const incoming = entry.split("Mensaje del prospecto:\\n")[1]?.split(/\\n\\nRespuesta de (?:Axira|Brain):\\n/)[0]?.trim();
              const reply = entry.split(/Respuesta de (?:Axira|Brain):\\n/)[1]?.trim();
              if (incoming) messages.push({ id: `crm-${row.id}-${index}-in`, text: incoming, at: null, fromBusiness: false });
              if (reply) messages.push({ id: `crm-${row.id}-${index}-out`, text: reply, at: null, fromBusiness: true });
            });
            return { asset, conversations: [{ id: `crm-${row.id}`, customerId, customerName: "Rolando Oquendo · QA", updatedAt: new Date(row.last_seen_at).toISOString(), messages }], source: "crm_history" };
          }
        } catch {
          console.warn("MESSENGER_QA_CRM_HISTORY_UNAVAILABLE");
        }
      }
    }
    return { asset, conversations: [], error: "conversations_read" };
  }
  return { asset, conversations: parseConversations(convResult.data, [page.id]) as Conversation[] };
}
