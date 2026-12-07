import type { Metadata } from "next";
import { neon } from "@neondatabase/serverless";
import "../../seguridad/security.css";
import "../../seguridad/instalaciones/installations.css";
import { securityOverview, securitySchemaReady } from "../../lib/security/store.mjs";
import { alertsReady } from "../../lib/security/alerts.mjs";
import RealSecurity, { type Overview } from "./RealSecurity";

export const metadata: Metadata = { title: "Seguridad · Cámaras y alarma | AxiomOS", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Protegida por el PIN del CRM (proxy.ts cubre /prospectos/*).
export default async function SeguridadRealPage() {
  const setup = { bridge: Boolean(process.env.SECURITY_BRIDGE_SECRET), alerts: alertsReady(), preview: process.env.VERCEL_ENV === "preview" };
  if (!process.env.DATABASE_URL) return <main className="scc"><h1>Seguridad</h1><p className="scc-sub">La base de datos no está configurada.</p></main>;
  const sql = neon(process.env.DATABASE_URL);
  const q = async (text: string, params: unknown[] = []) => (await sql.query(text, params)) as Record<string, unknown>[];
  let ready = false;
  try { ready = await securitySchemaReady(q); } catch { ready = false; }
  if (!ready) return (
    <main className="scc"><p className="scc-eyebrow">AxiomAI Security</p><h1>Cámaras y alarma (real)</h1>
      <div className="scc-card" style={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 14, padding: 16, maxWidth: 720 }}>
        <h2>Falta activar</h2>
        <p>Para guardar clientes, cámaras y alertas reales hay que crear las tablas de seguridad en la base (migraciones <code>20261207</code> y <code>20261208</code>). Eso se hace solo con autorización de Rolando y con respaldo previo.</p>
        <p className="muted small">Mientras tanto, el demo simulado está en <a href="/seguridad/instalaciones" style={{ color: "var(--accent)" }}>/seguridad/instalaciones</a>.</p>
      </div></main>);
  const data = await securityOverview(q) as unknown as Overview;
  return <RealSecurity data={data} setup={setup} />;
}
