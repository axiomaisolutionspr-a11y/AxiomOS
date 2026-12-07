import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { connectInstagramFromCode, instagramRedirectUri, subscribeInstagramWebhook } from "../../../../lib/instagram-login.mjs";
import { storeInstagramAccessToken } from "../../../../lib/instagram-token.mjs";
import { safeReturnTo } from "../../../../lib/meta-connect.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function finish(request: NextRequest, path: string, params: Record<string, string>) {
  const origin = process.env.AXIOMOS_APP_URL || new URL(request.url).origin;
  const url = new URL(path, origin);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const response = NextResponse.redirect(url);
  response.cookies.delete("axiomai_ig_oauth_state");
  return response;
}

// Regreso de Instagram: solo guarda el token si es la cuenta del negocio y se aprobaron los dos permisos.
export async function GET(request: NextRequest) {
  const query = new URL(request.url).searchParams;
  const returnTo = safeReturnTo(request.cookies.get("axiomai_ig_return_to")?.value, "/conectar/instagram");
  const state = query.get("state");
  const expected = request.cookies.get("axiomai_ig_oauth_state")?.value;
  if (!state || !expected || state !== expected) return finish(request, returnTo, { ig: "error", reason: "state" });
  const code = query.get("code");
  if (!code) return finish(request, returnTo, { ig: "cancelled" });

  // Preview comparte la base de producción: desde Preview no se guarda ni se suscribe nada.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return finish(request, returnTo, { ig: "error", reason: "preview" });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return finish(request, returnTo, { ig: "error", reason: "server_config" });

  try {
    const result = await connectInstagramFromCode({ code, redirectUri: instagramRedirectUri(request.url) });
    if (result.status !== "connected") {
      console.warn("INSTAGRAM_OAUTH_CONNECT_FAILED", { reason: result.reason });
      return finish(request, returnTo, { ig: "error", reason: result.reason });
    }
    const stored = await storeInstagramAccessToken(neon(databaseUrl), { token: result.token, expiresAt: result.expiresAt });
    if (stored.status !== "stored") {
      console.warn("INSTAGRAM_OAUTH_NOT_STORED");
      return finish(request, returnTo, { ig: "error", reason: "not_stored" });
    }
    console.info("INSTAGRAM_OAUTH_TOKEN_SAVED", { userId: result.userId });
    const webhook = await subscribeInstagramWebhook(result.token);
    if (webhook.ok) console.info("INSTAGRAM_OAUTH_WEBHOOK_SUBSCRIBED", { userId: result.userId });
    else console.warn("INSTAGRAM_OAUTH_WEBHOOK_SUBSCRIBE_FAILED", { errorCode: webhook.errorCode });
    return finish(request, returnTo, { ig: "connected", username: result.username, id: result.userId, webhook: webhook.ok ? "ok" : "failed" });
  } catch (error) {
    console.error("INSTAGRAM_OAUTH_CALLBACK_ERROR", { message: error instanceof Error ? error.message : "unknown" });
    return finish(request, returnTo, { ig: "error", reason: "network" });
  }
}
