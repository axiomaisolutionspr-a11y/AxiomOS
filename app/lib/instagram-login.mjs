// «Connect Instagram» con Business Login for Instagram (Instagram API with Instagram Login).
// code → token corto → token largo (60 días) → /me (user_id, username) → se guarda y se suscribe a los mensajes.
// Solo se acepta la cuenta de Instagram del negocio y solo si se aprobaron los dos permisos.
// Los tokens nunca se registran ni se devuelven al navegador.

export const IG_SCOPES = ["instagram_business_basic", "instagram_business_manage_messages"];
const DEFAULT_APP_ID = "1723434115432772";      // app de Instagram «AxiomAI Brain-IG» (no es secreto)
const DEFAULT_ACCOUNT_ID = "17841438864868032"; // cuenta profesional @axiomaisolutions (no es secreto)
const GRAPH = "https://graph.instagram.com";

export function instagramConfig(env = process.env) {
  return {
    appId: env.INSTAGRAM_APP_ID?.trim() || DEFAULT_APP_ID,
    appSecret: env.INSTAGRAM_APP_SECRET?.trim() || "",
    accountId: env.META_INSTAGRAM_ACCOUNT_ID?.trim() || DEFAULT_ACCOUNT_ID,
    version: env.INSTAGRAM_GRAPH_API_VERSION?.trim() || "v25.0",
  };
}

export function instagramAuthorizeUrl({ appId, redirectUri, state }) {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", IG_SCOPES.join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("enable_fb_login", "0");
  url.searchParams.set("force_reauth", "true"); // siempre se ve el inicio de sesión completo
  return url;
}

/** Meta devuelve los permisos como texto «a,b» o como lista. */
export function grantedScopes(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(",");
  return list.map(s => String(s).trim()).filter(Boolean);
}

export function missingScopes(granted) {
  const have = new Set(grantedScopes(granted));
  return IG_SCOPES.filter(s => !have.has(s));
}

/**
 * Conecta la cuenta de Instagram a partir del code de Instagram.
 * @returns {Promise<{status:"connected", token:string, expiresAt:string|null, userId:string, username:string}
 *   | {status:"error", reason:string}>}
 */
export async function connectInstagramFromCode({ code, redirectUri, env = process.env, fetchImpl = fetch, now = new Date() }) {
  const cfg = instagramConfig(env);
  if (!cfg.appSecret) return { status: "error", reason: "server_config" };
  const cleanCode = String(code || "").replace(/#_$/, "");
  if (!cleanCode) return { status: "error", reason: "missing_code" };

  // 1) code → token corto
  let short;
  try {
    const body = new URLSearchParams({ client_id: cfg.appId, client_secret: cfg.appSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code: cleanCode });
    const res = await fetchImpl("https://api.instagram.com/oauth/access_token", { method: "POST", body, cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    short = Array.isArray(data?.data) ? data.data[0] : data;
    if (!res.ok || typeof short?.access_token !== "string") return { status: "error", reason: "token_exchange" };
  } catch { return { status: "error", reason: "network" }; }
  if (missingScopes(short.permissions).length) return { status: "error", reason: "missing_permissions" };

  // 2) token corto → token largo (60 días)
  let long, expiresAt = null;
  try {
    const url = new URL(`${GRAPH}/access_token`);
    url.searchParams.set("grant_type", "ig_exchange_token");
    url.searchParams.set("client_secret", cfg.appSecret);
    url.searchParams.set("access_token", short.access_token);
    const res = await fetchImpl(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data?.access_token !== "string") return { status: "error", reason: "long_lived_exchange" };
    long = data.access_token;
    const seconds = Number(data.expires_in);
    if (Number.isFinite(seconds) && seconds > 0) expiresAt = new Date(now.getTime() + seconds * 1000).toISOString();
  } catch { return { status: "error", reason: "network" }; }

  // 3) ¿qué cuenta es? (instagram_business_basic: usuario e ID)
  let me;
  try {
    const url = new URL(`${GRAPH}/${cfg.version}/me`);
    url.searchParams.set("fields", "user_id,username");
    url.searchParams.set("access_token", long);
    const res = await fetchImpl(url, { cache: "no-store" });
    me = await res.json().catch(() => ({}));
    if (!res.ok || !me?.user_id) return { status: "error", reason: "profile_lookup" };
  } catch { return { status: "error", reason: "network" }; }
  if (String(me.user_id) !== cfg.accountId) return { status: "error", reason: "wrong_account" };

  return { status: "connected", token: long, expiresAt, userId: String(me.user_id), username: String(me.username || "") };
}

/** Suscribe la cuenta a los mensajes (en el panel de Meta sale como «Suscripción al webhook: Activado»). */
export async function subscribeInstagramWebhook(token, env = process.env, fetchImpl = fetch) {
  const cfg = instagramConfig(env);
  try {
    const url = new URL(`${GRAPH}/${cfg.version}/me/subscribed_apps`);
    url.searchParams.set("subscribed_fields", "messages");
    url.searchParams.set("access_token", token);
    const res = await fetchImpl(url, { method: "POST", cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.success !== false ? { ok: true } : { ok: false, errorCode: data?.error?.code ?? null };
  } catch { return { ok: false, errorCode: null }; }
}

/** URI de regreso registrada en Meta: {origen}/api/instagram/oauth/callback. */
export function instagramRedirectUri(requestUrl, env = process.env) {
  const origin = env.AXIOMOS_APP_URL || new URL(requestUrl).origin;
  return origin.replace(/\/$/, "") + "/api/instagram/oauth/callback";
}
