import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Messenger Page token obtained through "Conectar con Facebook" (/conectar/meta).
// The server exchanges the OAuth code for a long-lived user token and reads the
// Page token from /me/accounts; a Page token obtained that way does not expire.
// It is stored encrypted (AES-256-GCM) in public.integration_tokens and is only
// accepted for META_PAGE_ID. META_PAGE_ACCESS_TOKEN in Vercel stays as fallback.
// Token values are never logged, returned to the browser or put in redirects.
export const MESSENGER_TOKEN_NAME = "messenger_page_access_token";
const CACHE_MS = 5 * 60 * 1000;
let cache = null;

export function resetMessengerTokenCache() {
  cache = null;
}

function encryptionKey(env) {
  const secret = env.META_TOKEN_ENCRYPTION_KEY || env.META_APP_SECRET;
  if (!secret) return null;
  return createHash("sha256").update(`axiomos-messenger-token:${secret}`).digest();
}

export function encryptToken(token, env = process.env) {
  const key = encryptionKey(env);
  if (!key) throw new Error("missing_encryption_key");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(token), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptToken(blob, env = process.env) {
  const key = encryptionKey(env);
  const parts = String(blob || "").split(".");
  if (!key || parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// integration_tokens.seed_hash must be 64 hex chars: store a hash that binds the row to the page.
const pageMarker = (pageId) => createHash("sha256").update(`messenger-oauth:${pageId}`).digest("hex");

async function readStored(sql, env) {
  const pageId = env.META_PAGE_ID?.trim();
  if (!sql || !pageId) return null;
  try {
    const rows = await sql`
      SELECT token, seed_hash
      FROM public.integration_tokens
      WHERE name = ${MESSENGER_TOKEN_NAME}`;
    const row = rows[0];
    if (!row || row.seed_hash !== pageMarker(pageId)) return null;
    return decryptToken(row.token, env);
  } catch {
    console.warn("messenger_token_store_unavailable");
    return null;
  }
}

// Returns { token, source } where source is "oauth", "env" or null.
export async function getMessengerPageToken(sql, env = process.env, now = Date.now()) {
  if (cache && cache.expires > now && cache.pageId === env.META_PAGE_ID) return cache.value;
  const stored = await readStored(sql, env);
  const envToken = env.META_PAGE_ACCESS_TOKEN?.trim() || null;
  const value = stored ? { token: stored, source: "oauth" } : { token: envToken, source: envToken ? "env" : null };
  cache = { value, pageId: env.META_PAGE_ID, expires: now + CACHE_MS };
  return value;
}

export async function saveMessengerPageToken(sql, { pageId, token }, env = process.env, now = new Date()) {
  const blob = encryptToken(token, env);
  await sql`
    INSERT INTO public.integration_tokens (name, token, seed_hash, expires_at, refreshed_at)
    VALUES (${MESSENGER_TOKEN_NAME}, ${blob}, ${pageMarker(pageId)}, ${null}, ${now.toISOString()})
    ON CONFLICT (name) DO UPDATE SET
      token = EXCLUDED.token,
      seed_hash = EXCLUDED.seed_hash,
      expires_at = EXCLUDED.expires_at,
      refreshed_at = EXCLUDED.refreshed_at`;
  resetMessengerTokenCache();
}

async function graphJson(fetchImpl, url, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const response = await fetchImpl(url, { headers, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok && !data?.error, status: response.status, data };
}

// Exchanges an OAuth code for the non-expiring token of META_PAGE_ID.
// Returns { status: "connected", pageId, pageName, token } or { status: "error", reason }.
export async function connectPageFromCode({ code, redirectUri, env = process.env, fetchImpl = fetch }) {
  const appId = env.META_APP_ID || "1110045808187610";
  const secret = env.META_APP_SECRET;
  const pageId = env.META_PAGE_ID?.trim();
  const version = env.META_GRAPH_API_VERSION || "v25.0";
  if (!secret || !pageId) return { status: "error", reason: "server_config" };
  const base = `https://graph.facebook.com/${version}`;

  const codeUrl = new URL(`${base}/oauth/access_token`);
  codeUrl.searchParams.set("client_id", appId);
  codeUrl.searchParams.set("client_secret", secret);
  codeUrl.searchParams.set("redirect_uri", redirectUri);
  codeUrl.searchParams.set("code", code);
  const short = await graphJson(fetchImpl, codeUrl);
  if (!short.ok || typeof short.data.access_token !== "string") return { status: "error", reason: "token_exchange" };

  const longUrl = new URL(`${base}/oauth/access_token`);
  longUrl.searchParams.set("grant_type", "fb_exchange_token");
  longUrl.searchParams.set("client_id", appId);
  longUrl.searchParams.set("client_secret", secret);
  longUrl.searchParams.set("fb_exchange_token", short.data.access_token);
  const long = await graphJson(fetchImpl, longUrl);
  if (!long.ok || typeof long.data.access_token !== "string") return { status: "error", reason: "long_lived_exchange" };

  const pagesUrl = new URL(`${base}/me/accounts`);
  pagesUrl.searchParams.set("fields", "id,name,access_token,tasks");
  pagesUrl.searchParams.set("limit", "100");
  const pages = await graphJson(fetchImpl, pagesUrl, long.data.access_token);
  if (!pages.ok) return { status: "error", reason: "pages_lookup" };
  const page = (pages.data.data || []).find((item) => String(item?.id) === pageId);
  if (!page) return { status: "error", reason: "wrong_page" };
  if (typeof page.access_token !== "string" || page.access_token.length < 20) return { status: "error", reason: "missing_token" };
  const tasks = Array.isArray(page.tasks) ? page.tasks : [];
  if (!tasks.includes("MESSAGING") && !tasks.includes("MANAGE")) return { status: "error", reason: "no_messaging_role" };

  const checkUrl = new URL(`${base}/${encodeURIComponent(pageId)}`);
  checkUrl.searchParams.set("fields", "id,name");
  const check = await graphJson(fetchImpl, checkUrl, page.access_token);
  if (!check.ok || String(check.data.id) !== pageId) return { status: "error", reason: "token_check" };

  return { status: "connected", pageId, pageName: page.name || check.data.name || "Página", token: page.access_token };
}

// Health check without exposing the token: which source is active and whether Meta accepts it.
export async function messengerTokenStatus(sql, env = process.env, fetchImpl = fetch) {
  resetMessengerTokenCache();
  const { token, source } = await getMessengerPageToken(sql, env);
  const pageId = env.META_PAGE_ID?.trim();
  if (!token || !pageId) return { source, valid: false, reason: "not_configured" };
  const version = env.META_GRAPH_API_VERSION || "v25.0";
  const url = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}`);
  url.searchParams.set("fields", "id,name");
  try {
    const result = await graphJson(fetchImpl, url, token);
    if (result.ok && String(result.data.id) === pageId) return { source, valid: true, pageName: result.data.name || null };
    return { source, valid: false, reason: "meta_rejected", errorCode: result.data?.error?.code ?? null };
  } catch {
    return { source, valid: false, reason: "network" };
  }
}
