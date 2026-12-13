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
import {
  ACCIDENTS, BODY_TYPES, CAB_TYPES, CATEGORIES, CONDITIONS, DRIVETRAINS, FUELS, INVENTORY_KINDS, INVENTORY_STATUS, TITLE_STATUS,
  TRANSMISSIONS, answerFromInventory, decodeVinOffline, describeItem, isValidVin, itemTitle, mapVpicResult, money, normalizeVin, vinCheckDigitOk,
} from "../../../lib/axira-inventory.mjs";
import { neonCatalogDb } from "../../../lib/axira-catalog-store.js";
import { catalogSuggestions, decodeVin, findInCatalog, INVENTORY_TENANT, loadInventory } from "../../../lib/axira-inventory-store.js";
import { commercialIdentityAuth } from "../../../lib/commercial-identity-auth";
import { commercialIdentityDatabase, commercialMember, commercialOfferWriterDatabase } from "../../../lib/commercial-identity";
import { changeInventoryStatus, saveInventoryItem } from "./actions";

export const dynamic = "force-dynamic";

type Item = {
  id: string; kind: keyof typeof INVENTORY_KINDS; vin: string; make: string; model: string; edition: string; year: number | null;
  category: string | null; body_type: string | null; cab_type: string | null; doors: number | null; seats: number | null;
  engine: string; cylinders: number | null; displacement_l: number | null; horsepower: number | null; fuel: string | null;
  drivetrain: string | null; transmission: string | null; mileage: number | null; color: string; interior_color: string;
  condition: string | null; title_status: string | null; owners: number | null; accident_history: string | null;
  warranty: string; marbete: string; price_cents: number | null; down_payment_cents: number | null;
  monthly_payment_cents: number | null; payment_term_months: number | null; financing: boolean | null; features: string;
  description: string; photo_url: string; cost_cents: number | null; stock_number: string; arrived_on: string;
  days_in_stock: number | null; status: "disponible" | "apartado" | "vendido"; updated_at: string;
};
// Valores iniciales del formulario: de la unidad que se edita, del VIN o del catálogo.
type Prefill = Partial<Record<string, string | number | null>>;

const BADGE: Record<string, string> = {
  disponible: "bg-emerald-600 text-white", apartado: "bg-amber-100 text-amber-900", vendido: "bg-slate-200 text-slate-600 line-through",
};
const input = "rounded-lg border border-slate-300 bg-white p-2.5 text-base font-normal focus:border-blue-600 focus:outline-none";
const dollars = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(cents % 100 ? 2 : 0));
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-800">{label}{children}{hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}</label>;
}
function Choice({ name, options, value, empty = "—" }: { name: string; options: Record<string, string>; value: unknown; empty?: string }) {
  return <select name={name} defaultValue={str(value)} className={input}>
    <option value="">{empty}</option>{Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:col-span-2 sm:grid-cols-3">
    <legend className="px-1 text-sm font-bold uppercase tracking-wider text-blue-700">{title}</legend>{children}</fieldset>;
}

export default async function InventarioPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; error?: string; editar?: string; q?: string; ver?: string; vin?: string; year?: string; make?: string; model?: string; edition?: string }>;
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
  const reader = neonCatalogDb(sql);
  const result = await loadInventory(reader, INVENTORY_TENANT, { includeSold: true });
  const loadError = result.status !== "ok";
  const items = result.items as Item[];
  const isOwner = membership.role === "owner";
  const canEdit = isOwner && !loadError && Boolean(commercialOfferWriterDatabase());
  const isQa = process.env.VERCEL_ENV === "preview";
  const view = ["disponible", "apartado", "vendido"].includes(params.ver ?? "") ? params.ver as Item["status"] : null;
  const shown = view ? items.filter((i) => i.status === view) : items.filter((i) => i.status !== "vendido");
  const count = (s: Item["status"]) => items.filter((i) => i.status === s).length;
  const edit = params.editar ? items.find((i) => i.id === params.editar) : undefined;
  const question = (params.q ?? "").slice(0, 300);
  const preview = question ? answerFromInventory(items, question, { language: lang === "en" ? "en" : "es" }) : null;
  const value = (list: Item[]) => list.reduce((sum, i) => sum + (i.price_cents ?? 0), 0);

  // Identificación: por VIN (NHTSA) o por año/marca/modelo/edición (catálogo).
  let prefill: Prefill = {};
  let lookupNote: string | null = null, lookupError: string | null = null;
  const vin = normalizeVin(params.vin);
  if (!edit && vin) {
    if (!isValidVin(vin)) lookupError = "El VIN debe tener 17 letras y números (sin I, O ni Q).";
    else {
      const checkWarning = vinCheckDigitOk(vin) === false ? " Ojo: el dígito verificador del VIN no cuadra; revisa que esté bien copiado." : "";
      try {
        const decoded = mapVpicResult(await decodeVin(vin));
        if (!decoded.ok || !decoded.fields) lookupError = (decoded.error ?? "No se pudo identificar ese VIN.") + checkWarning;
        else {
          prefill = { ...decoded.fields, vin };
          lookupNote = (decoded.warning ?? `VIN identificado con NHTSA: ${[decoded.fields.year, decoded.fields.make, decoded.fields.model, decoded.fields.edition].filter(Boolean).join(" ")}. Revisa los datos y completa precio, millaje y estado.`) + checkWarning;
        }
      } catch {
        // Si NHTSA no responde, el VIN igual dice el año y la marca.
        const basic = decodeVinOffline(vin);
        prefill = { vin, year: basic?.year ?? null, make: basic?.make ?? "" };
        lookupNote = `NHTSA no respondió ahora mismo. Por el VIN: ${[basic?.year, basic?.make].filter(Boolean).join(" ") || "sin datos"}. Completa el modelo y lo demás, o intenta otra vez en un rato.${checkWarning}`;
      }
    }
  } else if (!edit && params.make && params.model) {
    const year = Number.parseInt(params.year ?? "", 10) || null;
    const found = await findInCatalog(reader, { year, make: params.make, model: params.model, edition: params.edition ?? "" }).catch(() => null);
    prefill = { year, make: params.make, model: params.model, edition: params.edition ?? "" };
    if (found) {
      prefill = { ...prefill, category: found.category, bodyType: found.body_type, cabType: found.cab_type, doors: found.doors, seats: found.seats,
        engine: found.engine, cylinders: found.cylinders, displacementL: found.displacement_l, horsepower: found.horsepower,
        fuel: found.fuel, drivetrain: found.drivetrain, transmission: found.transmission, edition: params.edition || found.edition };
      lookupNote = `Especificaciones tomadas del catálogo (${[found.year, found.make, found.model, found.edition].filter(Boolean).join(" ")}). Revísalas.`;
    } else lookupNote = "Ese modelo todavía no está en el catálogo: llena las especificaciones y, al guardar, quedará en el catálogo para la próxima vez.";
  }
  const f: Prefill = edit ? {
    kind: edit.kind, vin: edit.vin, make: edit.make, model: edit.model, edition: edit.edition, year: edit.year, category: edit.category,
    bodyType: edit.body_type, cabType: edit.cab_type, doors: edit.doors, seats: edit.seats, engine: edit.engine, cylinders: edit.cylinders,
    displacementL: edit.displacement_l, horsepower: edit.horsepower, fuel: edit.fuel, drivetrain: edit.drivetrain,
    transmission: edit.transmission, mileage: edit.mileage, color: edit.color, interiorColor: edit.interior_color,
    condition: edit.condition, titleStatus: edit.title_status, owners: edit.owners, accidentHistory: edit.accident_history,
    warranty: edit.warranty, marbete: edit.marbete, price: dollars(edit.price_cents), downPayment: dollars(edit.down_payment_cents),
    monthlyPayment: dollars(edit.monthly_payment_cents), paymentTermMonths: edit.payment_term_months,
    financing: edit.financing === true ? "si" : edit.financing === false ? "no" : "", features: edit.features,
    description: edit.description, photoUrl: edit.photo_url, cost: dollars(edit.cost_cents), stockNumber: edit.stock_number,
    arrivedOn: edit.arrived_on, status: edit.status,
  } : prefill;
  const suggestions = canEdit ? await catalogSuggestions(reader, { make: str(f.make) }) : { makes: [], models: [], editions: [], total: 0 };

  return <main lang={lang} data-fx-mode={mode} data-fx-theme={theme} style={themeStyle} className="fx min-h-screen bg-slate-100 text-slate-950">
    <FuturoFx />
    <header className="fx-has-brain bg-slate-950 px-5 py-7 text-white">
      <BrainButton label={t.brainButton} />
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-4">
        <HoloLogo label={t.backToCrm} href="/prospectos/autopilot" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300">AxiomOS Autopilot · {t.navInventory} {isQa && "· QA"}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Inventario que Axira conoce</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">Cada unidad con su identificación completa (VIN, año, marca, modelo, edición, rama, carrocería, motor), su estado, precio, pronto y si se fía. Cuando un cliente pregunta, Axira contesta con estos datos; lo que marques como <strong className="text-white">vendido</strong> deja de ofrecerse al momento.</p>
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

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Resumen del inventario">
        {(["disponible", "apartado", "vendido"] as const).map((s) =>
          <Link key={s} href={view === s ? "?" : `?ver=${s}`} aria-current={view === s ? "page" : undefined}
            className={`fx-tile block rounded-xl bg-white p-4 shadow-sm ${view === s ? "fx-tile-current" : ""}`}>
            <p className="text-3xl font-bold text-blue-700">{count(s)}</p><p className="mt-1 text-xs text-slate-600">{{ disponible: "Disponibles", apartado: "Apartados", vendido: "Vendidos" }[s]}</p>
            <p className="mt-2 text-xs font-semibold text-blue-700">{view === s ? "Ver todo" : "Ver"} →</p>
          </Link>)}
        <div className="fx-tile rounded-xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-blue-700">{money(value(items.filter((i) => i.status !== "vendido"))) || "$0"}</p>
          <p className="mt-1 text-xs text-slate-600">Valor del inventario a la venta</p>
        </div>
      </section>

      <section className="fx-card rounded-xl bg-white p-4 shadow-sm sm:p-5" aria-label="Probar a Axira">
        <h2 className="text-lg font-bold">Prueba lo que contesta Axira</h2>
        <p className="text-sm text-slate-600">Escribe lo que preguntaría un cliente. No se envía nada a nadie.</p>
        <form className="mt-3 flex flex-wrap gap-2" action="" method="get">
          <input name="q" defaultValue={question} maxLength={300} placeholder="¿Tienes una Tacoma 4x4? ¿Qué guaguas tienen por menos de $15,000?" className={`${input} min-w-0 flex-1`} />
          <button className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Preguntar</button>
        </form>
        {question && <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-slate-900">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Axira</p>
          <p className="mt-1 whitespace-pre-line">{preview ?? "Esa pregunta no es sobre el inventario: Axira contesta con su conversación normal y tiene el inventario a mano como datos."}</p>
        </div>}
      </section>

      <p className="text-sm text-slate-600">Rol: {isOwner ? "propietario (puedes editar)" : "solo lectura"}{!canEdit && isOwner && " · la edición no está habilitada en este entorno"} · La información del negocio (horario, dirección, requisitos del fiado) va en <Link href="/prospectos/autopilot/catalogo?tab=conocimiento" className="font-semibold text-blue-700">Centro Comercial → Conocimiento</Link>.</p>

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Unidades">
        {shown.length === 0 && !loadError && <p className="rounded-xl bg-white p-5 sm:col-span-2">{view ? "No hay unidades en este estado." : "Todavía no hay unidades. Añade la primera abajo."}</p>}
        {shown.map((item) => <article key={item.id} className="fx-card rounded-xl bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold">{itemTitle(item)}</h3>
              <p className="text-xs text-slate-500">{item.kind === "vehiculo" ? [item.category && CATEGORIES[item.category as keyof typeof CATEGORIES], item.body_type && BODY_TYPES[item.body_type as keyof typeof BODY_TYPES]].filter(Boolean).join(" · ") || "Vehículo" : INVENTORY_KINDS[item.kind]}
                {item.vin && ` · VIN ${item.vin}`}{item.stock_number && ` · Stock ${item.stock_number}`}</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[item.status]}`}>{INVENTORY_STATUS[item.status]}</span>
          </div>
          <p className="mt-2 text-sm text-slate-800">{describeItem(item, "es").replace(/ \(está apartado\)$/, "")}</p>
          {(item.features || item.description) && <p className="mt-1 text-sm text-slate-600">{[item.features, item.description].filter(Boolean).join(" · ")}</p>}
          <p className="mt-1 text-xs text-slate-500">
            {item.title_status && `${TITLE_STATUS[item.title_status as keyof typeof TITLE_STATUS]} · `}
            {item.accident_history && `${ACCIDENTS[item.accident_history as keyof typeof ACCIDENTS]} · `}
            {Number.isInteger(item.days_in_stock) && `${item.days_in_stock} días en inventario · `}
            {isOwner && Number.isInteger(item.cost_cents) && Number.isInteger(item.price_cents) && `Ganancia estimada ${money((item.price_cents ?? 0) - (item.cost_cents ?? 0))} (privado) · `}
            Actualizado {date.format(new Date(item.updated_at))}
          </p>
          {item.photo_url && <a href={item.photo_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold text-blue-700">Ver fotos ↗</a>}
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
        {!edit && <div className="mt-3 grid gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
          <p className="text-sm font-semibold text-blue-900">1. Identifica el vehículo (opcional, llena las especificaciones solo)</p>
          <form method="get" action="#formulario" className="flex flex-wrap items-end gap-2">
            <Field label="VIN (17 caracteres)"><input name="vin" defaultValue={vin} maxLength={17} placeholder="5TFAZ5CN0GX000000" className={`${input} uppercase`} /></Field>
            <button className="rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white">Buscar por VIN</button>
          </form>
          <form method="get" action="#formulario" className="flex flex-wrap items-end gap-2">
            <Field label="Año"><input name="year" inputMode="numeric" maxLength={4} defaultValue={params.year} className={`${input} w-24`} /></Field>
            <Field label="Marca"><input name="make" list="catalogo-marcas" defaultValue={params.make} className={input} /></Field>
            <Field label="Modelo"><input name="model" list="catalogo-modelos" defaultValue={params.model} className={input} /></Field>
            <Field label="Edición"><input name="edition" list="catalogo-ediciones" defaultValue={params.edition} placeholder="LX, SE, GT, AMG…" className={`${input} w-32`} /></Field>
            <button className="rounded-lg border border-blue-600 px-4 py-2.5 font-semibold text-blue-700">Buscar en el catálogo</button>
          </form>
          <p className="text-xs text-slate-600">El VIN se identifica con la base pública de NHTSA (gobierno de EE. UU.). El catálogo tiene {suggestions.total.toLocaleString("en-US")} identificaciones y crece con cada unidad que guardas.</p>
          {lookupNote && <p role="status" className="text-sm text-blue-900">{lookupNote}</p>}
          {lookupError && <p role="alert" className="text-sm text-red-800">{lookupError}</p>}
        </div>}
        <p className="mt-4 text-sm text-slate-600">{edit ? "" : "2. "}Axira usa exactamente lo que escribas aquí. Deja en blanco lo que no quieras que diga. El costo es privado: Axira nunca lo usa.</p>
        <datalist id="catalogo-marcas">{suggestions.makes.map((m: string) => <option key={m} value={m} />)}</datalist>
        <datalist id="catalogo-modelos">{suggestions.models.map((m: string) => <option key={m} value={m} />)}</datalist>
        <datalist id="catalogo-ediciones">{suggestions.editions.map((m: string) => <option key={m} value={m} />)}</datalist>
        <form action={saveInventoryItem} className="mt-4 grid gap-4 sm:grid-cols-2">
          {edit && <input type="hidden" name="id" value={edit.id} />}
          <Group title="Identificación">
            <Field label="Tipo"><select name="kind" defaultValue={str(f.kind) || "vehiculo"} className={input}>
              {Object.entries(INVENTORY_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="VIN"><input name="vin" maxLength={17} defaultValue={str(f.vin)} className={`${input} uppercase`} /></Field>
            <Field label="Año"><input name="year" inputMode="numeric" maxLength={4} defaultValue={str(f.year)} className={input} /></Field>
            <Field label="Marca" hint="En productos es opcional"><input name="make" list="catalogo-marcas" maxLength={60} defaultValue={str(f.make)} className={input} /></Field>
            <Field label="Modelo o nombre del producto"><input name="model" list="catalogo-modelos" required maxLength={120} defaultValue={str(f.model)} placeholder="Tacoma" className={input} /></Field>
            <Field label="Edición" hint="LX, SE, GT, AMG, SR5, Limited…"><input name="edition" list="catalogo-ediciones" maxLength={60} defaultValue={str(f.edition)} className={input} /></Field>
            <Field label="Rama" hint="Cómo lo busca el cliente"><Choice name="category" options={CATEGORIES} value={f.category} empty="Según la carrocería" /></Field>
            <Field label="Carrocería"><Choice name="bodyType" options={BODY_TYPES} value={f.bodyType} /></Field>
            <Field label="Cabina (pickups)"><Choice name="cabType" options={CAB_TYPES} value={f.cabType} /></Field>
            <Field label="Puertas"><input name="doors" inputMode="numeric" maxLength={1} defaultValue={str(f.doors)} className={input} /></Field>
            <Field label="Pasajeros (asientos)"><input name="seats" inputMode="numeric" maxLength={2} defaultValue={str(f.seats)} className={input} /></Field>
            <Field label="Número de stock" hint="Opcional, para ti"><input name="stockNumber" maxLength={40} defaultValue={str(f.stockNumber)} className={input} /></Field>
          </Group>
          <Group title="Motor y mecánica">
            <Field label="Motor" hint="Ejemplo: 3.5L V6"><input name="engine" maxLength={60} defaultValue={str(f.engine)} className={input} /></Field>
            <Field label="Litros"><input name="displacementL" inputMode="decimal" maxLength={4} defaultValue={str(f.displacementL)} className={input} /></Field>
            <Field label="Cilindros"><input name="cylinders" inputMode="numeric" maxLength={2} defaultValue={str(f.cylinders)} className={input} /></Field>
            <Field label="Caballos de fuerza (HP)"><input name="horsepower" inputMode="numeric" maxLength={4} defaultValue={str(f.horsepower)} className={input} /></Field>
            <Field label="Combustible"><Choice name="fuel" options={FUELS} value={f.fuel} /></Field>
            <Field label="Tracción"><Choice name="drivetrain" options={DRIVETRAINS} value={f.drivetrain} /></Field>
            <Field label="Transmisión"><Choice name="transmission" options={TRANSMISSIONS} value={f.transmission} /></Field>
          </Group>
          <Group title="Estado e historial">
            <Field label="Millaje"><input name="mileage" inputMode="numeric" defaultValue={str(f.mileage)} className={input} /></Field>
            <Field label="Condición"><Choice name="condition" options={CONDITIONS} value={f.condition} /></Field>
            <Field label="Título"><Choice name="titleStatus" options={TITLE_STATUS} value={f.titleStatus} /></Field>
            <Field label="Dueños anteriores"><input name="owners" inputMode="numeric" maxLength={2} defaultValue={str(f.owners)} className={input} /></Field>
            <Field label="Accidentes (Carfax)"><Choice name="accidentHistory" options={ACCIDENTS} value={f.accidentHistory} /></Field>
            <Field label="Marbete vence" hint="Ejemplo: 08/2027"><input name="marbete" maxLength={20} defaultValue={str(f.marbete)} className={input} /></Field>
            <Field label="Color exterior"><input name="color" maxLength={40} defaultValue={str(f.color)} className={input} /></Field>
            <Field label="Color interior"><input name="interiorColor" maxLength={40} defaultValue={str(f.interiorColor)} className={input} /></Field>
            <Field label="Garantía" hint="Ejemplo: 3 meses en motor y transmisión"><input name="warranty" maxLength={120} defaultValue={str(f.warranty)} className={input} /></Field>
          </Group>
          <Group title="Precio y financiamiento">
            <Field label="Precio (USD)"><input name="price" inputMode="decimal" defaultValue={str(f.price)} placeholder="18995" className={input} /></Field>
            <Field label="Pronto desde (USD)"><input name="downPayment" inputMode="decimal" defaultValue={str(f.downPayment)} placeholder="2000" className={input} /></Field>
            <Field label="Pagos desde, al mes (USD)" hint="Axira dirá que es aproximado"><input name="monthlyPayment" inputMode="decimal" defaultValue={str(f.monthlyPayment)} className={input} /></Field>
            <Field label="Plazo (meses)"><input name="paymentTermMonths" inputMode="numeric" maxLength={2} defaultValue={str(f.paymentTermMonths)} className={input} /></Field>
            <Field label="¿Se fía?"><Choice name="financing" options={{ si: "Sí", no: "No" }} value={f.financing} empty="No decir" /></Field>
            <Field label="Costo (privado)" hint="Solo tú lo ves; sirve para la ganancia"><input name="cost" inputMode="decimal" defaultValue={str(f.cost)} className={input} /></Field>
          </Group>
          <Group title="Más información">
            <Field label="Equipo" hint="Cámara, CarPlay, asientos en piel…"><textarea name="features" maxLength={600} rows={3} defaultValue={str(f.features)} className={input} /></Field>
            <Field label="Detalles que Axira puede mencionar"><textarea name="description" maxLength={600} rows={3} defaultValue={str(f.description)} className={input} /></Field>
            <div className="grid gap-4">
              <Field label="Enlace a las fotos" hint="https://… (álbum o publicación)"><input name="photoUrl" type="url" maxLength={500} defaultValue={str(f.photoUrl)} className={input} /></Field>
              <Field label="Fecha de entrada"><input name="arrivedOn" type="date" defaultValue={str(f.arrivedOn)} className={input} /></Field>
              <Field label="Estado"><select name="status" defaultValue={str(f.status) || "disponible"} className={input}>
                {Object.entries(INVENTORY_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            </div>
          </Group>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white">{edit ? "Guardar cambios" : "Añadir al inventario"}</button>
            {(edit || vin || params.make) && <Link href="?" className="rounded-lg border border-slate-300 px-5 py-2.5 font-semibold text-slate-700">Cancelar</Link>}
          </div>
        </form>
      </section>}
    </div>
  </main>;
}
