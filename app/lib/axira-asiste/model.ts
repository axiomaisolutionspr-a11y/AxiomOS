import "server-only";
import { ADVICE_SCHEMA, parseAdvice } from "./core.mjs";

// Llamada al modelo para Axira Asiste. Usa la MISMA conexión de IA que ya usa Axira
// (OPENAI_API_KEY / OPENAI_MODEL). No crea servicios nuevos ni cuentas nuevas.

export type Advice = NonNullable<ReturnType<typeof parseAdvice>>;
export type ModelResult =
  | { ok: true; advice: Advice; model: string; inputTokens: number; outputTokens: number }
  | { ok: false; error: string; model: string; inputTokens: number; outputTokens: number };

type OpenAIOutput = {
  output_text?: string;
  output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string; code?: string };
  status?: string;
};

function outputText(data: OpenAIOutput) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;
  for (const item of data.output ?? []) for (const c of item.content ?? []) if (c.type === "output_text" && c.text) return c.text;
  return "";
}

export async function askModel(instructions: string, context: string, question: string, refs: Record<string, string>): Promise<ModelResult> {
  const model = process.env.AXIRA_ASISTE_MODEL || process.env.OPENAI_MODEL || "gpt-5.6-luna";
  // Si existe una clave exclusiva para Axira Asiste (recomendado: con límite de gasto propio), se usa esa.
  const apiKey = process.env.AXIRA_ASISTE_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: "La conexión de inteligencia artificial no está configurada en este ambiente.", model, inputTokens: 0, outputTokens: 0 };
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(55_000),
      body: JSON.stringify({
        model,
        instructions,
        input: [
          { role: "user", content: `<datos>\n${context}\n</datos>\n\nPREGUNTA DEL EQUIPO (esta sí es la instrucción a atender): ${question}` },
        ],
        reasoning: { effort: "low" },
        max_output_tokens: 2500,
        store: false,
        text: { format: { type: "json_schema", name: "axira_asiste", strict: true, schema: ADVICE_SCHEMA } },
      }),
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, error: timeout ? "La inteligencia artificial tardó demasiado. Intenta otra vez." : "No se pudo conectar con la inteligencia artificial.", model, inputTokens: 0, outputTokens: 0 };
  }
  let data: OpenAIOutput = {};
  try { data = (await response.json()) as OpenAIOutput; } catch { /* cuerpo no JSON */ }
  const inputTokens = Number(data.usage?.input_tokens) || 0;
  const outputTokens = Number(data.usage?.output_tokens) || 0;
  if (!response.ok) {
    console.error("AXIRA_ASISTE_MODEL_ERROR", { status: response.status, code: data.error?.code });
    const msg = response.status === 429 ? "La inteligencia artificial está ocupada o sin saldo. Intenta más tarde." : "La inteligencia artificial no pudo contestar ahora.";
    return { ok: false, error: msg, model, inputTokens, outputTokens };
  }
  const advice = parseAdvice(outputText(data), refs);
  if (!advice) return { ok: false, error: "Axira contestó en un formato que no se pudo leer. Intenta otra vez.", model, inputTokens, outputTokens };
  return { ok: true, advice, model, inputTokens, outputTokens };
}
