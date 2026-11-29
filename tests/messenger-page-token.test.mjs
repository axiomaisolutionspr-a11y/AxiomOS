import assert from "node:assert/strict";
import test from "node:test";
import {
  connectPageFromCode,
  decryptToken,
  encryptToken,
  getMessengerPageToken,
  messengerTokenStatus,
  resetMessengerTokenCache,
  saveMessengerPageToken,
} from "../app/lib/messenger-page-token.mjs";

const PAGE_ID = "1325916230598298";
const ENV = { META_APP_SECRET: "test-app-secret", META_PAGE_ID: PAGE_ID, META_PAGE_ACCESS_TOKEN: "ENVtoken_value_1234567890" };
const PAGE_TOKEN = "EAApage_token_value_abcdefghijklmnop";

function fakeSql({ failRead = false } = {}) {
  const state = { row: null };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (text.includes("SELECT")) {
      if (failRead) throw new Error("db down");
      return state.row ? [state.row] : [];
    }
    if (text.includes("INSERT")) {
      const [name, token, seed_hash] = values;
      state.row = { name, token, seed_hash };
      return [];
    }
    throw new Error("unexpected query");
  };
  return { sql, state };
}

test("encrypt/decrypt round trip; stored value never contains the token", () => {
  const blob = encryptToken(PAGE_TOKEN, ENV);
  assert.ok(!blob.includes(PAGE_TOKEN));
  assert.equal(decryptToken(blob, ENV), PAGE_TOKEN);
  assert.equal(decryptToken(blob, { ...ENV, META_APP_SECRET: "other" }), null);
  assert.equal(decryptToken("garbage", ENV), null);
});

test("falls back to env token when nothing stored or DB fails", async () => {
  resetMessengerTokenCache();
  assert.deepEqual(await getMessengerPageToken(fakeSql().sql, ENV), { token: ENV.META_PAGE_ACCESS_TOKEN, source: "env" });
  resetMessengerTokenCache();
  assert.deepEqual(await getMessengerPageToken(fakeSql({ failRead: true }).sql, ENV), { token: ENV.META_PAGE_ACCESS_TOKEN, source: "env" });
  resetMessengerTokenCache();
  assert.deepEqual(await getMessengerPageToken(null, ENV), { token: ENV.META_PAGE_ACCESS_TOKEN, source: "env" });
});

test("stored OAuth token wins, only for the configured page", async () => {
  const { sql, state } = fakeSql();
  await saveMessengerPageToken(sql, { pageId: PAGE_ID, token: PAGE_TOKEN }, ENV);
  assert.ok(!state.row.token.includes(PAGE_TOKEN));
  resetMessengerTokenCache();
  assert.deepEqual(await getMessengerPageToken(sql, ENV), { token: PAGE_TOKEN, source: "oauth" });
  resetMessengerTokenCache();
  const otherPage = await getMessengerPageToken(sql, { ...ENV, META_PAGE_ID: "999" });
  assert.equal(otherPage.source, "env");
});

function graphFetch({ pages, check = { id: PAGE_ID, name: "AxiomAI Solutions" } }) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(String(url));
    calls.push({ path: u.pathname, auth: init?.headers?.Authorization || null, grant: u.searchParams.get("grant_type") });
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (u.pathname.endsWith("/oauth/access_token")) {
      return json({ access_token: u.searchParams.get("grant_type") === "fb_exchange_token" ? "LONGuser_token_1234567890" : "SHORTuser_token_1234567890" });
    }
    if (u.pathname.endsWith("/me/accounts")) return json({ data: pages });
    if (u.pathname.endsWith(`/${PAGE_ID}`)) return json(check);
    return json({ error: { code: 100 } }, 400);
  };
  return { fetchImpl, calls };
}

test("connect: exchanges to long-lived token and returns the configured page token", async () => {
  const { fetchImpl, calls } = graphFetch({ pages: [
    { id: "111", name: "Otra", access_token: "EAAother_page_token_123456", tasks: ["MANAGE"] },
    { id: PAGE_ID, name: "AxiomAI Solutions", access_token: PAGE_TOKEN, tasks: ["MESSAGING", "MODERATE"] },
  ] });
  const result = await connectPageFromCode({ code: "abc", redirectUri: "https://x/cb", env: ENV, fetchImpl });
  assert.equal(result.status, "connected");
  assert.equal(result.token, PAGE_TOKEN);
  assert.ok(calls.some((c) => c.grant === "fb_exchange_token"));
  assert.equal(calls.find((c) => c.path.endsWith("/me/accounts")).auth, "Bearer LONGuser_token_1234567890");
});

test("connect: rejects other pages, missing messaging role and missing config", async () => {
  const other = graphFetch({ pages: [{ id: "111", name: "Otra", access_token: "EAAother_page_token_123456", tasks: ["MANAGE"] }] });
  assert.deepEqual(await connectPageFromCode({ code: "abc", redirectUri: "https://x/cb", env: ENV, fetchImpl: other.fetchImpl }), { status: "error", reason: "wrong_page" });
  const noRole = graphFetch({ pages: [{ id: PAGE_ID, name: "AxiomAI", access_token: PAGE_TOKEN, tasks: ["ANALYZE"] }] });
  assert.deepEqual(await connectPageFromCode({ code: "abc", redirectUri: "https://x/cb", env: ENV, fetchImpl: noRole.fetchImpl }), { status: "error", reason: "no_messaging_role" });
  assert.deepEqual(await connectPageFromCode({ code: "abc", redirectUri: "https://x/cb", env: { META_APP_SECRET: "s" }, fetchImpl: other.fetchImpl }), { status: "error", reason: "server_config" });
});

test("status never includes the token", async () => {
  const { sql } = fakeSql();
  await saveMessengerPageToken(sql, { pageId: PAGE_ID, token: PAGE_TOKEN }, ENV);
  const { fetchImpl } = graphFetch({ pages: [] });
  const status = await messengerTokenStatus(sql, ENV, fetchImpl);
  assert.deepEqual(status, { source: "oauth", valid: true, pageName: "AxiomAI Solutions" });
  assert.ok(!JSON.stringify(status).includes(PAGE_TOKEN));
});

test("stored row satisfies integration_tokens constraints", async () => {
  const { sql, state } = fakeSql();
  await saveMessengerPageToken(sql, { pageId: PAGE_ID, token: PAGE_TOKEN }, ENV);
  assert.match(state.row.name, /^[a-z0-9_]{3,64}$/);
  assert.match(state.row.seed_hash, /^[0-9a-f]{64}$/);
  assert.ok(state.row.token.length >= 20);
});
