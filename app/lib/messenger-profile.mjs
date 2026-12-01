// Looks up the public name of a Messenger sender (PSID) with the page token.
// Returns null on any failure so the CRM keeps its generic label; never throws, never logs the token.
export async function messengerProfileName(psid, token, env = process.env, fetchImpl = fetch, timeoutMs = 3000) {
  if (!psid || !token || !/^\d{5,32}$/.test(String(psid))) return null;
  const version = env.META_GRAPH_API_VERSION || "v25.0";
  const url = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(String(psid))}`);
  url.searchParams.set("fields", "first_name,last_name,name");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.error) return null;
    const full = [data.first_name, data.last_name].filter((v) => typeof v === "string" && v.trim()).join(" ").trim() || (typeof data.name === "string" ? data.name.trim() : "");
    const clean = full.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").slice(0, 80).trim();
    return clean || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
