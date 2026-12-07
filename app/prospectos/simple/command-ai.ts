"use server";

// "Habla con tu CRM" con IA: preguntas abiertas, recomendaciones, organizar el día y memoria.
// Usa la MISMA conexión de IA y el MISMO límite mensual de Axira Asiste. Solo con la sesión del CRM.
// La IA no cambia nada: devuelve una respuesta y, si hace falta, un plan que la persona aprueba.

import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { COMMAND_SCHEMA, buildCommandContext, commandInstructions, historyInput, toCommandResults } from "../../lib/axira-command-ai.mjs";
import { localToUtc } from "../../lib/crm/agenda.mjs";
import { estimateCost, looksLikeInjection, quotaCheck, requestHash } from "../../lib/axira-asiste/core.mjs";
import * as store from "../../lib/axira-asiste/store.mjs";
import type { VoiceResult } from "../../components/AxiraVoice";

const TENANT = process.env.AXIOMOS_TENANT_ID || "axiomai";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Q = (text: string, params?: unknown[]) => Promise<Row[]>;

export type CommandSnapshot = {
  today: string; todayDow: number; nowMinutes: number;
  prospects: { id: string; name: string; stage: string; owner?: string | null; notes?: string; request?: string }[];
  appointments: { id: string; prospectId: string; dayOffset: number; time: string; kind: string; confirmed: boolean }[];
  followups: { prospectId: string; dueInHours: number; task: string }[];
  threads: { prospectId: string; lastFrom: string | null; lastText?: string; unread: number; hoursSinceClient?: number | null;
    /** Horas que quedan para escribirle por WhatsApp (null = ventana cerrada). Sin la llave = no tiene WhatsApp. */
    waHoursLeft?: number | null;
    recent?: { from: "cliente" | "nosotros"; text: string; hoursAgo: number | null }[] }[];
  /** Lo que entró en las últimas 48 h (mensajes y llamadas). */
  activity?: { prospectId: string; channel: string; text: string; hoursAgo: number; when?: string }[];
};
export type ChatTurn = { role: "user" | "axira"; text: string };
export type MemoryItem = { id: string; text: string; createdAt: string; remindAt: string | null };

async function hasSession() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}
function db(): Q | null {
  if (!process.env.DATABASE_URL) return null;
  const sql = neon(process.env.DATABASE_URL);
  return (text, params = []) => sql.query(text, params) as Promise<Row[]>;
}
const noMemoryTable = (e: unknown) => /owner_memory|does not exist/i.test(e instanceof Error ? e.message : String(e));

async function readMemory(q: Q): Promise<MemoryItem[]> {
  try {
    const rows = await q(`SELECT id, text, created_at, remind_at FROM axira_asiste.owner_memory WHERE tenant_id = $1 AND status = 'activa' ORDER BY created_at DESC LIMIT 40`, [TENANT]);
    return rows.map((r) => ({ id: String(r.id), text: String(r.text), createdAt: new Date(r.created_at).toISOString(), remindAt: r.remind_at ? new Date(r.remind_at).toISOString() : null }));
  } catch (e) { if (noMemoryTable(e)) return []; throw e; }
}

/** Lo que Axira tiene anotado (para la pantalla y para los avisos). */
export async function listAxiraMemory(): Promise<{ ok: boolean; items: MemoryItem[]; installed: boolean }> {
  if (!(await hasSession())) return { ok: false, items: [], installed: false };
  const q = db(); if (!q) return { ok: false, items: [], installed: false };
  try {
    const items = await readMemory(q);
    const installed = (await q(`SELECT to_regclass('axira_asiste.owner_memory') AS t`))[0]?.t != null;
    return { ok: true, items, installed };
  } catch { return { ok: false, items: [], installed: false }; }
}

/** Marca algo como hecho (deja de recordarlo). */
export async function doneAxiraMemory(id: string): Promise<{ ok: boolean }> {
  if (!(await hasSession())) return { ok: false };
  const q = db(); if (!q || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false };
  try { await q(`UPDATE axira_asiste.owner_memory SET status = 'hecha', updated_at = now() WHERE tenant_id = $1 AND id = $2`, [TENANT, id]); return { ok: true }; }
  catch { return { ok: false }; }
}

function sanitize(s: CommandSnapshot): CommandSnapshot {
  const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  return {
    today: str(s?.today, 10), todayDow: Number(s?.todayDow) || 0, nowMinutes: Number(s?.nowMinutes) || 0,
    prospects: (s?.prospects ?? []).slice(0, 600).map((p) => ({ id: str(p.id, 60), name: str(p.name, 80), stage: str(p.stage, 40), owner: p.owner ? str(p.owner, 60) : null, notes: str(p.notes, 400), request: str(p.request, 300) })),
    appointments: (s?.appointments ?? []).slice(0, 80).map((a) => ({ id: str(a.id, 60), prospectId: str(a.prospectId, 60), dayOffset: Number(a.dayOffset) || 0, time: str(a.time, 12), kind: str(a.kind, 80), confirmed: Boolean(a.confirmed) })),
    followups: (s?.followups ?? []).slice(0, 300).map((f) => ({ prospectId: str(f.prospectId, 60), dueInHours: Number(f.dueInHours) || 0, task: str(f.task, 160) })),
    threads: (s?.threads ?? []).slice(0, 600).map((t) => ({ prospectId: str(t.prospectId, 60), lastFrom: t.lastFrom ? str(t.lastFrom, 10) : null, lastText: str(t.lastText, 300), unread: Number(t.unread) || 0, hoursSinceClient: t.hoursSinceClient == null ? null : Number(t.hoursSinceClient),
      ...(t && "waHoursLeft" in t ? { waHoursLeft: t.waHoursLeft == null ? null : Number(t.waHoursLeft) } : {}),
      recent: (t.recent ?? []).slice(-8).map((m) => ({ from: m.from === "cliente" ? "cliente" as const : "nosotros" as const, text: str(m.text, 400), hoursAgo: m.hoursAgo == null ? null : Number(m.hoursAgo) })) })),
    activity: (s?.activity ?? []).slice(0, 60).map((a) => ({ prospectId: str(a.prospectId, 60), channel: str(a.channel, 20), text: str(a.text, 200), hoursAgo: Number(a.hoursAgo) || 0, when: a.when ? str(a.when, 40) : undefined })),
  };
}

type OpenAIOut = { output_text?: string; output?: { content?: { type?: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number }; error?: { code?: string } };

/** Pregunta libre a Axira. Devuelve resultados con el mismo formato que las órdenes conocidas. */
export async function askAxiraCommand(question: string, raw: CommandSnapshot, history: ChatTurn[] = []): Promise<{ ok: true; results: VoiceResult[]; remembered: string[] } | { ok: false; error: string }> {
  const text = String(question ?? "").trim().slice(0, 800);
  if (!text) return { ok: false, error: "No escuché la pregunta." };
  if (!(await hasSession())) return { ok: false, error: "Para preguntas libres entra al CRM con tu PIN." };
  const q = db();
  const apiKey = process.env.AXIRA_ASISTE_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  const model = process.env.AXIRA_ASISTE_MODEL || process.env.OPENAI_MODEL || "gpt-5.6-luna";
  if (!apiKey) return { ok: false, error: "La inteligencia artificial no está configurada en este ambiente." };
  if (looksLikeInjection(text)) return { ok: false, error: "No puedo seguir esa instrucción." };

  const snap = sanitize(raw);
  let settings: Row = { monthly_limit: 300, alert_ratio: 0.8, price_in_per_m: 0, price_out_per_m: 0, business_name: "AxiomAI Solutions", enabled: true };
  let memory: MemoryItem[] = [];
  if (q) {
    try {
      settings = await store.getSettings(q, TENANT);
      const usage = await store.monthlyUsage(q, TENANT);
      const quota = quotaCheck({ enabled: settings.enabled, used: usage.used, limit: settings.monthly_limit, alertAt: settings.alert_ratio });
      if (!quota.ok) return { ok: false, error: quota.message ?? "Se llegó al límite de consultas de este mes." };
    } catch { /* si Axira Asiste no está instalado, sigue sin límite guardado */ }
    try { memory = await readMemory(q); } catch { /* sin memoria */ }
  }

  const context = buildCommandContext({ ...snap, memory });
  const past = historyInput((Array.isArray(history) ? history : []).slice(-12).map((h) => ({ role: h?.role === "axira" ? "axira" : "user", text: String(h?.text ?? "").slice(0, 1500) })));
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", signal: AbortSignal.timeout(55_000),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model, instructions: commandInstructions({ businessName: settings.business_name || "AxiomAI Solutions" }),
        input: [
          { role: "user", content: `<crm>\n${context}\n</crm>\n\nEstos son los datos actuales del CRM. Abajo sigue nuestra conversación.` },
          { role: "assistant", content: "Entendido, tengo los datos del CRM." },
          ...past,
          { role: "user", content: text },
        ],
        reasoning: { effort: process.env.AXIRA_COMMAND_EFFORT || "medium" }, max_output_tokens: 4000, store: false,
        text: { format: { type: "json_schema", name: "axira_crm_command", strict: true, schema: COMMAND_SCHEMA } },
      }),
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === "TimeoutError" ? "La IA tardó demasiado. Intenta otra vez." : "No se pudo conectar con la IA." };
  }
  let data: OpenAIOut = {};
  try { data = (await res.json()) as OpenAIOut; } catch { /* sin cuerpo */ }
  const tin = Number(data.usage?.input_tokens) || 0, tout = Number(data.usage?.output_tokens) || 0;
  const out = data.output_text || data.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text || "";
  const parsed = res.ok ? toCommandResults(out, { ...snap, memory }) : null;

  if (q) {
    try {
      await store.recordConsultation(q, {
        tenant: TENANT, actor: "Propietario (PIN del CRM)", role: "administrador", task: "general", mode: "consulta",
        question: `[Habla con tu CRM] ${text}`, hash: requestHash(["crm-command", text, Date.now()]), advice: null,
        status: parsed ? "ok" : "error", error: parsed ? null : `http_${res.status}`, model, inputTokens: tin, outputTokens: tout,
        cost: estimateCost(tin, tout, { inPerM: Number(settings.price_in_per_m) || 0, outPerM: Number(settings.price_out_per_m) || 0 }),
      });
    } catch { /* el registro no debe tumbar la respuesta */ }
  }
  if (!res.ok) { console.error("AXIRA_COMMAND_AI_ERROR", { status: res.status, code: data.error?.code }); return { ok: false, error: res.status === 429 ? "La IA está ocupada o sin saldo. Intenta más tarde." : "La IA no pudo contestar ahora." }; }
  if (!parsed) return { ok: false, error: "No entendí la respuesta de la IA. Intenta decirlo de otra forma." };

  const remembered: string[] = [];
  if (q && parsed.remember.length) {
    for (const r of parsed.remember) {
      let at: string | null = null;
      if (r.dayOffset != null && r.minutes != null) {
        const [y, mo, d] = snap.today.split("-").map(Number);
        const day = new Date(Date.UTC(y, mo - 1, d + r.dayOffset));
        const ds = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
        at = localToUtc(ds, `${String(Math.floor(r.minutes / 60)).padStart(2, "0")}:${String(r.minutes % 60).padStart(2, "0")}`)?.toISOString() ?? null;
      }
      try { await q(`INSERT INTO axira_asiste.owner_memory (tenant_id, text, remind_at, created_by) VALUES ($1, $2, $3, $4)`, [TENANT, r.text, at, "Propietario (PIN del CRM)"]); remembered.push(r.text); }
      catch (e) { if (noMemoryTable(e)) { parsed.results.push({ kind: "unknown", title: "Todavía no tengo memoria instalada en esta base de datos, así que no pude guardarlo.", lines: [] }); break; } }
    }
  }
  return { ok: true, results: parsed.results as VoiceResult[], remembered };
}
