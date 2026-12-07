import { NextRequest, NextResponse } from "next/server";
import { instagramAuthorizeUrl, instagramConfig, instagramRedirectUri } from "../../../lib/instagram-login.mjs";
import { safeReturnTo } from "../../../lib/meta-connect.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inicio de «Connect Instagram»: manda al inicio de sesión de Instagram (Business Login for Instagram).
export async function GET(request: NextRequest) {
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get("return_to"), "/conectar/instagram");
  const state = crypto.randomUUID();
  const url = instagramAuthorizeUrl({ appId: instagramConfig().appId, redirectUri: instagramRedirectUri(request.url), state });
  const response = NextResponse.redirect(url);
  const cookie = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
  response.cookies.set("axiomai_ig_oauth_state", state, cookie);
  response.cookies.set("axiomai_ig_return_to", returnTo, cookie);
  return response;
}
