/* AxiomAI CRM: service worker mínimo para que la app se instale en computadoras.
 * No guarda datos de clientes: solo muestra un aviso si no hay internet al abrir el CRM. */
const OFFLINE_HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AxiomAI CRM</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#040a1a;color:#e8f3ff;font:16px system-ui,sans-serif;text-align:center">
<div><img src="/app-icons/icon-192.png" width="96" height="96" alt="" style="border-radius:20px"><h1 style="font-size:20px">Sin conexión</h1>
<p>El CRM necesita internet. Revisa la conexión y vuelve a intentar.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:0;background:#1d6fe8;color:#fff;font-weight:700">Reintentar</button></div></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open("axiomai-crm-v1").then((c) => c.addAll(["/app-icons/icon-192.png"])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/prospectos")) return;
  event.respondWith(fetch(req).catch(() => new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
