import { test } from "node:test";
import assert from "node:assert/strict";
import { connectInstagramFromCode, grantedScopes, instagramAuthorizeUrl, missingScopes, subscribeInstagramWebhook } from "../app/lib/instagram-login.mjs";
import { storeInstagramAccessToken, getInstagramAccessToken } from "../app/lib/instagram-token.mjs";

const ENV = { INSTAGRAM_APP_SECRET: "app-secret-de-prueba", META_INSTAGRAM_ACCOUNT_ID: "17841400000000001" };
const json = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

function fakeMeta({ permissions = "instagram_business_basic,instagram_business_manage_messages", userId = "17841400000000001", nested = true } = {}) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ u, method: opts.method || "GET", body: opts.body ? String(opts.body) : "" });
    if (u.startsWith("https://api.instagram.com/oauth/access_token")) {
      const row = { access_token: "TOKEN-CORTO-1234567890", user_id: userId, permissions };
      return json(nested ? { data: [row] } : row);
    }
    if (u.includes("/access_token?grant_type=ig_exchange_token")) return json({ access_token: "TOKEN-LARGO-1234567890", expires_in: 5184000 });
    if (u.includes("/me?")) return json({ user_id: userId, username: "axiomaisolutions" });
    if (u.includes("/me/subscribed_apps")) return json({ success: true });
    return json({}, false, 404);
  };
  return { calls, fetchImpl };
}

test("el enlace de Instagram pide solo los dos permisos y siempre muestra el inicio de sesión", () => {
  const url = instagramAuthorizeUrl({ appId: "1", redirectUri: "https://x.test/cb", state: "s" });
  assert.equal(url.origin + url.pathname, "https://www.instagram.com/oauth/authorize");
  assert.equal(url.searchParams.get("scope"), "instagram_business_basic,instagram_business_manage_messages");
  assert.equal(url.searchParams.get("force_reauth"), "true");
});

test("permisos: acepta texto o lista y dice cuáles faltan", () => {
  assert.deepEqual(grantedScopes("a, b"), ["a", "b"]);
  assert.deepEqual(missingScopes(["instagram_business_basic"]), ["instagram_business_manage_messages"]);
  assert.deepEqual(missingScopes("instagram_business_basic,instagram_business_manage_messages"), []);
});

test("conecta la cuenta correcta: token largo, usuario e ID", async () => {
  const { calls, fetchImpl } = fakeMeta();
  const r = await connectInstagramFromCode({ code: "abc#_", redirectUri: "https://x.test/cb", env: ENV, fetchImpl, now: new Date("2026-12-07T00:00:00Z") });
  assert.equal(r.status, "connected");
  assert.equal(r.username, "axiomaisolutions");
  assert.equal(r.userId, "17841400000000001");
  assert.equal(r.token, "TOKEN-LARGO-1234567890");
  assert.equal(r.expiresAt, "2027-02-05T00:00:00.000Z");
  assert.match(calls[0].body, /code=abc(&|$)/, "quita el #_ del final del code");
  assert.match(calls[0].body, /grant_type=authorization_code/);
});

test("también entiende la respuesta sin «data» y con permisos en lista", async () => {
  const { fetchImpl } = fakeMeta({ nested: false, permissions: ["instagram_business_basic", "instagram_business_manage_messages"] });
  assert.equal((await connectInstagramFromCode({ code: "c", redirectUri: "r", env: ENV, fetchImpl })).status, "connected");
});

test("rechaza otra cuenta, permisos incompletos o falta de configuración", async () => {
  assert.deepEqual(await connectInstagramFromCode({ code: "c", redirectUri: "r", env: ENV, fetchImpl: fakeMeta({ userId: "999" }).fetchImpl }), { status: "error", reason: "wrong_account" });
  assert.deepEqual(await connectInstagramFromCode({ code: "c", redirectUri: "r", env: ENV, fetchImpl: fakeMeta({ permissions: "instagram_business_basic" }).fetchImpl }), { status: "error", reason: "missing_permissions" });
  assert.deepEqual(await connectInstagramFromCode({ code: "c", redirectUri: "r", env: {}, fetchImpl: fakeMeta().fetchImpl }), { status: "error", reason: "server_config" });
  const down = async () => { throw new Error("sin red"); };
  assert.deepEqual(await connectInstagramFromCode({ code: "c", redirectUri: "r", env: ENV, fetchImpl: down }), { status: "error", reason: "network" });
});

test("suscribe la cuenta a los mensajes", async () => {
  const { calls, fetchImpl } = fakeMeta();
  assert.deepEqual(await subscribeInstagramWebhook("TOKEN-LARGO-1234567890", ENV, fetchImpl), { ok: true });
  assert.equal(calls[0].method, "POST");
  assert.match(calls[0].u, /\/me\/subscribed_apps\?subscribed_fields=messages/);
});

test("guarda el token nuevo y el sistema lo usa", async () => {
  const rows = new Map();
  const sql = async (strings, ...values) => {
    const q = strings.join("?");
    if (q.includes("INSERT INTO public.integration_tokens")) { rows.set(values[0], { token: values[1], seed_hash: values[2], refreshed_at: values[4] }); return []; }
    if (q.includes("FROM public.integration_tokens")) { const r = rows.get("instagram_access_token"); return r ? [r] : []; }
    return [];
  };
  const env = { INSTAGRAM_ACCESS_TOKEN: "TOKEN-SEMILLA-EN-VERCEL-123" };
  assert.deepEqual(await storeInstagramAccessToken(sql, { token: "TOKEN-LARGO-1234567890" }, env), { status: "stored" });
  assert.equal(await getInstagramAccessToken(sql, env), "TOKEN-LARGO-1234567890");
  assert.deepEqual(await storeInstagramAccessToken(sql, { token: "TOKEN-LARGO-1234567890" }, {}), { status: "not_stored" });
});

test("la URI de regreso usa AXIOMOS_APP_URL si existe", async () => {
  const { instagramRedirectUri } = await import("../app/lib/instagram-login.mjs");
  assert.equal(instagramRedirectUri("https://x.vercel.app/api/instagram/oauth", {}), "https://x.vercel.app/api/instagram/oauth/callback");
  assert.equal(instagramRedirectUri("https://x.vercel.app/a", { AXIOMOS_APP_URL: "https://www.axiomaisolutions.org/" }), "https://www.axiomaisolutions.org/api/instagram/oauth/callback");
});
