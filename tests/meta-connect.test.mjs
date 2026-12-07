import { test } from "node:test";
import assert from "node:assert/strict";
import { COPY, connectResult, pickLang, safeReturnTo } from "../app/lib/meta-connect.mjs";

test("return_to solo acepta rutas de este sitio", () => {
  assert.equal(safeReturnTo("/conectar/meta"), "/conectar/meta");
  assert.equal(safeReturnTo("/prospectos/meta-inbox?x=1"), "/prospectos/meta-inbox?x=1");
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "evil", "", null, "/a\nb"]) {
    assert.equal(safeReturnTo(bad), "/conectar/meta", String(bad));
  }
});

test("inglés por defecto, español con lang=es", () => {
  assert.equal(pickLang(undefined), "en");
  assert.equal(pickLang("fr"), "en");
  assert.equal(pickLang("es"), "es");
});

test("muestra el resultado al volver de Meta", () => {
  assert.deepEqual(connectResult({}), { kind: "none", title: "", body: "" });
  const ok = connectResult({ meta: "connected", page: "AxiomAI Solutions" });
  assert.equal(ok.kind, "connected");
  assert.equal(ok.title, "Connected: AxiomAI Solutions");
  assert.equal(connectResult({ meta: "connected", page: "<b>x</b>" }).title, "Connected: bx/b");
  assert.equal(connectResult({ meta: "cancelled" }).kind, "cancelled");
  assert.match(connectResult({ meta: "error", reason: "wrong_page" }).body, /not the Page configured/);
  assert.match(connectResult({ meta: "error", reason: "token_exchange" }).body, /did not approve/);
  assert.match(connectResult({ meta: "error", reason: "wrong_page" }, "es").body, /no es la página/);
});

test("los pasos nombran cada permiso que se pide a Meta", () => {
  for (const lang of ["en", "es"]) {
    const text = COPY[lang].steps.map(s => s.join(" ")).join(" ");
    for (const p of ["pages_show_list", "pages_manage_metadata", "pages_messaging"]) assert.ok(text.includes(p), `${lang}: ${p}`);
  }
});
