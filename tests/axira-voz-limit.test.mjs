import test from "node:test";
import assert from "node:assert/strict";
import { clientIp, createLimiter, sameOrigin } from "../app/lib/axira-voz-limit.mjs";

const H = (o) => new Headers(o);

test("solo acepta peticiones desde nuestra propia página", () => {
  assert.equal(sameOrigin(H({ host: "axiomaisolutions.org", origin: "https://axiomaisolutions.org" })), true);
  assert.equal(sameOrigin(H({ host: "www.axiomaisolutions.org", referer: "https://www.axiomaisolutions.org/prospectos" })), true);
  assert.equal(sameOrigin(H({ host: "axiomaisolutions.org", origin: "https://otra-pagina.com" })), false);
  assert.equal(sameOrigin(H({ host: "axiomaisolutions.org" })), false, "sin Origin ni Referer (curl) se rechaza");
  assert.equal(sameOrigin(H({ host: "a.vercel.app", origin: "https://axiomaisolutions.org" }), ["axiomaisolutions.org"]), true);
});

test("toma la primera IP de x-forwarded-for", () => {
  assert.equal(clientIp(H({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" })), "1.2.3.4");
  assert.equal(clientIp(H({})), "desconocida");
});

test("tope de peticiones y de letras por IP, y se reinicia con la ventana", () => {
  const lim = createLimiter({ windowMs: 1000, maxRequests: 2, maxChars: 100, maxText: 50 });
  assert.equal(lim.take("a", 10, 0).ok, true);
  assert.equal(lim.take("a", 10, 1).ok, true);
  const no = lim.take("a", 10, 2);
  assert.equal(no.ok, false); assert.ok(no.retryAfter > 0);
  assert.equal(lim.take("b", 10, 2).ok, true, "otra IP tiene su propio tope");
  assert.equal(lim.take("a", 10, 1500).ok, true, "pasada la ventana vuelve a permitir");
  const lim2 = createLimiter({ windowMs: 1000, maxRequests: 10, maxChars: 30, maxText: 50 });
  assert.equal(lim2.take("c", 25, 0).ok, true);
  assert.equal(lim2.take("c", 10, 1).ok, false, "el tope de letras también frena");
});
