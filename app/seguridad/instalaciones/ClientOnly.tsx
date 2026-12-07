"use client";
import dynamic from "next/dynamic";

// Los datos viven en el navegador (localStorage): se dibuja solo del lado del cliente.
const SecurityInstallations = dynamic(() => import("./SecurityInstallations"), { ssr: false, loading: () => <main className="scc"><p className="scc-sub">Cargando…</p></main> });
export default function ClientOnly() { return <SecurityInstallations />; }
