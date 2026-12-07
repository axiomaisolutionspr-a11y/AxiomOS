import { NextRequest, NextResponse } from "next/server";
import { safeReturnTo } from "../../../../lib/meta-connect.mjs";
import { neon } from "@neondatabase/serverless";
import { connectPageFromCode, saveMessengerPageToken, subscribeMessengerWebhook } from "../../../../lib/messenger-page-token.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORIGIN = process.env.AXIOMOS_APP_URL || "https://axiomaisolutions.org";

function appOrigin(request: NextRequest) {
  return (process.env.AXIOMOS_APP_URL || new URL(request.url).origin || ORIGIN).replace(/\/$/, "");
}

function callbackUri(request: NextRequest) {
  return appOrigin(request) + "/api/meta/oauth/callback";
}

function finish(request: NextRequest, path: string, params: Record<string, string>) {
  const url = new URL(path, appOrigin(request));
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = NextResponse.redirect(url);
  response.cookies.delete("axiomai_meta_oauth_state");
  return response;
}

export async function GET(request: NextRequest) {
  const query = new URL(request.url).searchParams;
  const returnTo = safeReturnTo(request.cookies.get("axiomai_meta_return_to")?.value);
  const state = query.get("state");
  const expected = request.cookies.get("axiomai_meta_oauth_state")?.value;
  const code = query.get("code");

  if (!state || !expected || state !== expected) return finish(request, returnTo, { meta: "error", reason: "state" });
  if (!code) return finish(request, returnTo, { meta: "cancelled" });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return finish(request, returnTo, { meta: "error", reason: "server_config" });

  try {
    const result = await connectPageFromCode({ code, redirectUri: callbackUri(request) });
    if (result.status !== "connected") {
      console.warn("META_OAUTH_CONNECT_FAILED", { reason: String(result.reason || "unknown") });
      return finish(request, returnTo, { meta: "error", reason: String(result.reason || "unknown") });
    }
    await saveMessengerPageToken(neon(databaseUrl), { pageId: String(result.pageId), token: String(result.token) });
    console.info("META_OAUTH_PAGE_TOKEN_SAVED", { pageId: result.pageId });
    // Reconnecting is the owner's explicit action: make sure Meta keeps sending Messenger webhooks.
    const webhook = await subscribeMessengerWebhook(String(result.token));
    if (webhook.ok) console.info("META_OAUTH_WEBHOOK_SUBSCRIBED", { pageId: result.pageId });
    else console.warn("META_OAUTH_WEBHOOK_SUBSCRIBE_FAILED", { reason: webhook.reason, errorCode: webhook.errorCode ?? null });
    const response = finish(request, returnTo, { meta: "connected", page: String(result.pageName || "Facebook Page") });
    response.cookies.set("axiomai_meta_connected", "1", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 86400, path: "/" });
    return response;
  } catch (error) {
    console.error("META_OAUTH_CALLBACK_ERROR", { message: error instanceof Error ? error.message : "unknown" });
    return finish(request, returnTo, { meta: "error", reason: "network" });
  }
}
