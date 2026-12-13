import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import BrainButton from "../brain-button";
import SignOut from "../sign-out";
import HoloLogo from "../holo-logo";
import FuturoFx from "../futuro-fx";
import AppNav from "../app-nav";
import ExperienceControls from "../experience-controls";
import { uiPrefs } from "../prefs";
import { BODY_TYPES, INVENTORY_KINDS, INVENTORY_STATUS, answerFromInventory, describeItem, itemTitle } from "../../../lib/axira-inventory.mjs";
import { neonCatalogDb } from "../../../lib/axira-catalog-store.js";
import { INVENTORY_TENANT, loadInventory } from "../../../lib/axira-inventory-store.js";
import { commercialIdentityAuth } from "../../../lib/commercial-identity-auth";
import { commercialIdentityDatabase, commercialMember, commercialOfferWriterDatabase } from "../../../lib/commercial-identity";
import { changeInventoryStatus, saveInventoryItem } from "./actions";

export const dynamic = "force-dynamic";

type Item = {
  id: string; kind: keyof typeof INVENTORY_KINDS; body_type: string | null; make: string; model: string; year: number | null;
  mileage: number | null; color: string; transmission: string | null; price_cents: number | null; down_payment_cents: number | null;
  monthly_payment_cents: number | null; financing: boolean | null; description: string; stock_number: string;
  status: "disponible" | "apartado" | "vendido"; updated_at: string;
};

const BADGE: Record<string, string> = {
  disponible: "bg-emerald-600 text-white", apartado: "bg-amber-100 text-amber-900", vendido: "bg-slate-200 text-slate-600 line-through",
};
const input = "rounded-lg border border-slate-300 bg-white p-2.5 text-base font-normal focus:border-blue-600 focus:outline-none";
const dollars = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(cents % 100 ? 2 : 0));

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-800">{label}{children}{hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}</label>;
}

export default async function InventarioPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; error?: string; editar?: string; q?: string; ver?: string }>;
}) {
  const { lang, mode, theme, hue, themeStyle, t, locale } = await uiPrefs();
  const date = new Intl.DateTimeFormat(locale, { timeZone: "America/Puerto_Rico", dateStyle: "medium", timeStyle: "short" });
  const auth = commercialIdentityAuth(), sql = commercialIdentityDatabase();
  if (!auth || !sql) return <main className="p-8"><h1 className="text-xl font-bold">{t.accessUnavailable}</h1></main>;
  const { data, error } = await auth.getSession();
  if (error || !data?.user) redirect("/prospectos/autopilot/acceso");
  let membership;
  try { membership = await commercialMember(sql, data.user.id); }
  catch { return <main className="p-8"><h1>{t.permissionFailed}</h1></main>; }
  if (!membership) return <main className="p-8"><h1>{t.noPermission}</h1><SignOut lang={lang} /></main>;

  const params = await searchParams;
  const result = await loadInventory(neonCatalogDb(sql), INVENTORY_TENANT, { includeSold: true });
  const loadError = result.status !== "ok";
  const items = result.items as Item[];
  const canEdit = membership.role === "owner" && !loadError && Boolean(commercialOfferWriterDatabase());
  const isQa = process.env.VERCEL_ENV === "preview";
  const view = ["disponible", "apartado", "vendido"].includes(params.ver ?? "") ? params.ver as Item["status"] : null;
  const shown = view ? items.filter((i) => i.status === view) : items.filter((i) => i.status !== "vendido");
  const count = (s: Item["status"]) => items.filter((i) => i.status === s).length;
  const edit = params.editar ? items.find((i) => i.id === params.editar) : undefined;
  const question = (params.q ?? "").slice(0, 300);
  const preview = question ? answerFromInventory(items, question, { language: lang === "en" ? "en" : "es" }) : null;

  return <main lang={lang} data-fx-mode={mode} data-fx-theme={theme} style={themeStyle} className="fx min-h-screen bg-slate-100 text-slate-950">
    <FuturoFx />
    <header className="fx-has-brain bg-slate-950 px-5 py-7 text-white">
      <BrainButton label={t.brainButton} />
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-4">
        <HoloLogo label={t.backToCrm} href="/prospectos/autopilot" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300">AxiomOS Autopilot · {t.navInventory} {isQa && "· QA"}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Inventario que Axira conoce</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">Autos, productos y accesorios con su precio, pronto y si se fía. Cuando un cliente pregunta por un modelo, Axira contesta con estos datos; lo que marques como <strong className="text-white">vendido</strong> deja de ofrecerse al momento.</p>
        </div>
        <div className="grid justify-items-start gap-3 sm:justify-items-end">
          <ExperienceControls lang={lang} mode={mode} theme={theme} hue={hue} />
          <div className="flex items-center gap-3"><Link href="/prospectos/autopilot" className="rounded-lg border border-slate-600 px-3 py-2 text-sm">{t.back}</Link><SignOut lang={lang} /></div>
        </div>
      </div>
    </header>

    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-5">
      <AppNav t={t} current="inventario" />
      {params.ok && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">{params.ok}</p>}
      {params.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">{params.error}</p>}
      {loadError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">No se pudo leer el inventario en este momento.</p>}

      <section className="grid grid-cols-3 gap-3" aria-label="Resumen del inventario">
        {(["disponible", "apartado", "vendido"] as const).map((s) =>
          <Link key={s} href={view === s ? "?" : `?ver=${s}`} aria-current={view === s ? "page" : undefined}
            className={`fx-tile block rounded-xl bg-white p-4 shadow-sm ${view === s ? "fx-tile-current" : ""}`}>
            <p className="text-3xl font-bold text-blue-700">{count(s)}</p><p className="mt-1 text-xs text-slate-600">{{ disponible: "Disponibles", apartado: "Apartados", vendido: "Vendidos" }[s]}</p>
            <p className="mt-2 text-xs font-semibold text-blue-700">{view === s ? "Ver todo" : "Ver"} →</p>
          </Link>)}
      </section>

      <section className="fx-card rounded-xl bg-white p-4 shadow-sm sm:p-5" aria-label="Probar a Axira">
        <h2 className="text-lg font-bold">Prueba lo que contesta Axira</h2>
        <p className="text-sm text-slate-600">Escribe lo que preguntaría un cliente. No se envía nada a nadie.</p>
        <form className="mt-3 flex flex-wrap gap-2" action="" method="get">
          <input name="q" defaultValue={question} maxLength={300} placeholder="¿Tienes alguna Tacoma? ¿Qué tienen por menos de $15,000?" className={`${input} min-w-0 flex-1`} />
          <button className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Preguntar</button>
        </form>
        {question && <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-slate-900">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Axira</p>
          <p className="mt-1 whitespace-pre-line">{preview ?? "Esa pregunta no es sobre el inventario: Axira contesta con su conversación normal y tiene el inventario a mano como datos."}</p>
        </div>}
      </section>

      <p className="text-sm text-slate-600">Rol: {membership.role === "owner" ? "propietario (puedes editar)" : "solo lectura"}{!canEdit && membership.role === "owner" && " · la edición no está habilitada en este entorno"} · La información del negocio (horario, dirección, requisitos del fiado) va en <Link href="/prospectos/autopilot/catalogo?tab=conocimiento" className="font-semibold text-blue-700">Centro Comercial → Conocimiento</Link>.</p>

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Unidades">
        {shown.length === 0 && !loadError && <p className="rounded-xl bg-white p-5 sm:col-span-2">{view ? "No hay unidades en este estado." : "Todavía no hay unidades. Añade la primera abajo."}</p>}
        {shown.map((item) => <article key={item.id} className="fx-card rounded-xl bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold">{itemTitle(item)}</h3>
              <p className="text-xs text-slate-500">{INVENTORY_KINDS[item.kind]}{item.body_type && ` · ${BODY_TYPES[item.body_type as keyof typeof BODY_TYPES] ?? item.body_type}`}{item.stock_number && ` · Stock ${item.stock_number}`} · {date.format(new Date(item.updated_at))}</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[item.status]}`}>{INVENTORY_STATUS[item.status]}</span>
          </div>
          <p className="mt-2 text-sm text-slate-800">{describeItem(item, "es").replace(/ \(está apartado\)$/, "")}</p>
          {item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}
          {canEdit && <div className="mt-3 flex flex-wrap items-center gap-2">
            {(["disponible", "apartado", "vendido"] as const).filter((s) => s !== item.status).map((s) =>
              <form key={s} action={changeInventoryStatus}>
                <input type="hidden" name="id" value={item.id} /><input type="hidden" name="status" value={s} />
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700">Marcar {INVENTORY_STATUS[s].toLowerCase()}</button>
              </form>)}
            <Link href={`?editar=${item.id}#formulario`} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-blue-700">Editar</Link>
          </div>}
        </article>)}
      </section>

      {canEdit && <section id="formulario" className="fx-card scroll-mt-4 rounded-xl bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-lg font-bold">{edit ? `Editar ${itemTitle(edit)}` : "Añadir al inventario"}</h2>
        <p className="text-sm text-slate-600">Axira usa exactamente lo que escribas aquí. Deja en blanco lo que no quieras que diga.</p>
        <form action={saveInventoryItem} className="mt-4 grid gap-4 sm:grid-cols-2">
          {edit && <input type="hidden" name="id" value={edit.id} />}
          <Field label="Tipo"><select name="kind" defaultValue={edit?.kind ?? "vehiculo"} className={input}>
            {Object.entries(INVENTORY_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Clase de vehículo" hint="Para que Axira conteste «¿tienen guaguas?» o «¿tienen pickups?»"><select name="bodyType" defaultValue={edit?.body_type ?? ""} className={input}>
            <option value="">—</option>{Object.entries(BODY_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Marca" hint="Ejemplo: Toyota (en productos es opcional)"><input name="make" maxLength={60} defaultValue={edit?.make} className={input} /></Field>
          <Field label="Modelo o nombre del producto"><input name="model" required maxLength={120} defaultValue={edit?.model} placeholder="Tacoma" className={input} /></Field>
          <Field label="Año"><input name="year" inputMode="numeric" maxLength={4} defaultValue={edit?.year ?? ""} className={input} /></Field>
          <Field label="Millaje"><input name="mileage" inputMode="numeric" defaultValue={edit?.mileage ?? ""} className={input} /></Field>
          <Field label="Color"><input name="color" maxLength={40} defaultValue={edit?.color} className={input} /></Field>
          <Field label="Transmisión"><select name="transmission" defaultValue={edit?.transmission ?? ""} className={input}>
            <option value="">—</option><option value="automatica">Automática</option><option value="estandar">Estándar</option></select></Field>
          <Field label="Precio (USD)"><input name="price" inputMode="decimal" defaultValue={dollars(edit?.price_cents)} placeholder="18995" className={input} /></Field>
          <Field label="Pronto desde (USD)"><input name="downPayment" inputMode="decimal" defaultValue={dollars(edit?.down_payment_cents)} placeholder="2000" className={input} /></Field>
          <Field label="Pagos desde, al mes (USD)" hint="Opcional; Axira dirá que es aproximado"><input name="monthlyPayment" inputMode="decimal" defaultValue={dollars(edit?.monthly_payment_cents)} className={input} /></Field>
          <Field label="¿Se fía?"><select name="financing" defaultValue={edit?.financing === true ? "si" : edit?.financing === false ? "no" : ""} className={input}>
            <option value="">No decir</option><option value="si">Sí</option><option value="no">No</option></select></Field>
          <Field label="Número de stock" hint="Opcional, para ti"><input name="stockNumber" maxLength={40} defaultValue={edit?.stock_number} className={input} /></Field>
          <Field label="Estado"><select name="status" defaultValue={edit?.status ?? "disponible"} className={input}>
            {Object.entries(INVENTORY_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <div className="sm:col-span-2"><Field label="Detalles que Axira puede mencionar" hint="Ejemplo: 4x4, cámara de reversa, un solo dueño"><textarea name="description" maxLength={600} rows={3} defaultValue={edit?.description} className={input} /></Field></div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white">{edit ? "Guardar cambios" : "Añadir"}</button>
            {edit && <Link href="?" className="rounded-lg border border-slate-300 px-5 py-2.5 font-semibold text-slate-700">Cancelar</Link>}
          </div>
        </form>
      </section>}
    </div>
  </main>;
}
