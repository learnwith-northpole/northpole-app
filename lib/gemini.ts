import "server-only";
import { keyRotator } from "./rotator";

// LLM REST client supporting both Groq (OpenAI-compatible) and Google Gemini.
// Automatically selects the provider based on the configured API key format (e.g. gsk_ for Groq).

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GROQ_BASE = "https://api.groq.com/openai/v1";

export type Tier = "fast" | "best";

export const config = {
  get key() {
    return keyRotator.getActiveKey();
  },
  get isGroq() {
    return this.key.startsWith("gsk_");
  },
  get provider() {
    return this.isGroq ? "groq" : "gemini";
  },
  get models() {
    if (this.isGroq) {
      const fastEnv = process.env.GROQ_MODEL_FAST || process.env.NORTHPOLE_MODEL_FAST;
      const bestEnv = process.env.GROQ_MODEL_BEST || process.env.NORTHPOLE_MODEL_BEST;
      return {
        fast: (fastEnv && !fastEnv.includes("gemini") ? fastEnv : "openai/gpt-oss-20b"),
        best: (bestEnv && !bestEnv.includes("gemini") ? bestEnv : "openai/gpt-oss-120b"),
        // Only Groq model that reads images; used for thread questions with attachments.
        vision: process.env.GROQ_MODEL_VISION || "qwen/qwen3.8-27b",
        embed: "local-bow-256",
      };
    }
    return {
      fast: process.env.NORTHPOLE_MODEL_FAST || "gemini-3.5-flash-lite",
      best: process.env.NORTHPOLE_MODEL_BEST || "gemini-3.8-flash",
      vision: process.env.NORTHPOLE_MODEL_BEST || "gemini-3.8-flash",
      embed: process.env.NORTHPOLE_MODEL_EMBED || "gemini-embedding-001",
    };
  },
};

/** Demo mode: no key configured, so canned responses stand in for the LLM. */
export const demoMode = () => !keyRotator.hasKeys();

export class GeminiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

async function callGemini(path: string, body: unknown, init?: { stream?: boolean }) {
  return keyRotator.execute(async (apiKey) => {
    const res = await fetch(`${GEMINI_BASE}/${path}${init?.stream ? "?alt=sse" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      let msg = text;
      try {
        msg = JSON.parse(text).error?.message ?? text;
      } catch {}
      throw new GeminiError(`Gemini ${res.status}: ${msg}`, res.status);
    }
    return res;
  });
}

interface Part {
  text?: string;
  thought?: boolean;
}
interface GenResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

function textOf(r: GenResponse) {
  return (r.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join("");
}

export interface Turn {
  role: "user" | "model";
  text: string;
  /** Base64 images attached to a user turn (vision). */
  images?: { mime: string; data: string }[];
}

function contents(turns: Turn[]) {
  return turns.map((t) => ({
    role: t.role,
    parts: [{ text: t.text }, ...(t.images ?? []).map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } }))],
  }));
}

/** OpenAI-style message content: plain text, or text + image parts for vision. */
function openaiContent(t: Turn) {
  if (!t.images?.length) return t.text;
  return [
    { type: "text", text: t.text },
    ...t.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } })),
  ];
}

/**
 * Structured-output call.
 * Uses Groq's json_object mode when using a Groq key (gsk_), or Gemini's responseJsonSchema.
 */
export async function generateJSON<T>(tier: Tier, system: string, prompt: string, schema: object): Promise<T> {
  const model = config.models[tier];

  if (config.isGroq) {
    return keyRotator.execute(async (apiKey) => {
      const systemInstruction = `${system}\n\nIMPORTANT: You must return ONLY a valid JSON object matching this schema:\n${JSON.stringify(schema, null, 2)}`;
      const res = await fetch(`${GROQ_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: prompt },
          ],
          response_format: { type: "json_object" },
          temperature: 0.2,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        let msg = text;
        try {
          msg = JSON.parse(text).error?.message ?? text;
        } catch {}
        throw new GeminiError(`Groq ${res.status}: ${msg}`, res.status);
      }

      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = data.choices?.[0]?.message?.content ?? "";
      if (!text) throw new GeminiError("Groq returned empty response");

      try {
        return JSON.parse(text) as T;
      } catch {
        const m = text.match(/\{[\s\S]*\}/);
        if (m) return JSON.parse(m[0]) as T;
        throw new GeminiError("Groq returned invalid JSON");
      }
    });
  }

  // Gemini branch
  const base = {
    systemInstruction: { parts: [{ text: system }] },
    contents: contents([{ role: "user", text: prompt }]),
  };
  let res: Response;
  try {
    res = await callGemini(`models/${model}:generateContent`, {
      ...base,
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
    });
  } catch (e) {
    // Older/alternate models only accept the OpenAPI-style `responseSchema`.
    if (!(e instanceof GeminiError) || e.status !== 400) throw e;
    res = await callGemini(`models/${model}:generateContent`, {
      ...base,
      generationConfig: { responseMimeType: "application/json", responseSchema: schema },
    });
  }
  const data = (await res.json()) as GenResponse;
  const text = textOf(data);
  if (!text) throw new GeminiError(`Empty response (${data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? "unknown"})`);
  try {
    return JSON.parse(text) as T;
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]) as T;
    throw new GeminiError("Model returned invalid JSON");
  }
}

/** Streaming text call: yields text chunks as they arrive. */
export async function* streamText(tier: Tier, system: string, turns: Turn[]): AsyncGenerator<string> {
  const hasImages = turns.some((t) => t.images?.length);
  const model = hasImages ? config.models.vision : config.models[tier];

  if (config.isGroq) {
    const res = await keyRotator.execute(async (apiKey) => {
      const res = await fetch(`${GROQ_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: system },
            ...turns.map((t) => ({ role: t.role === "model" ? "assistant" : "user", content: openaiContent(t) })),
          ],
          stream: true,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        let msg = text;
        try {
          msg = JSON.parse(text).error?.message ?? text;
        } catch {}
        throw new GeminiError(`Groq ${res.status}: ${msg}`, res.status);
      }
      return res;
    });

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
          const chunk = parsed.choices?.[0]?.delta?.content;
          if (chunk) yield chunk;
        } catch {}
      }
    }
    return;
  }

  // Gemini branch
  const res = await callGemini(
    `models/${model}:streamGenerateContent`,
    { systemInstruction: { parts: [{ text: system }] }, contents: contents(turns) },
    { stream: true },
  );
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const chunk = textOf(JSON.parse(payload) as GenResponse);
        if (chunk) yield chunk;
      } catch {}
    }
  }
}

/** Batch embeddings for routing (spec §5.1). */
export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  if (config.isGroq) {
    // Groq has no embeddings endpoint. Use deterministic 256-d bag-of-words vectorizer.
    return texts.map((text) => {
      const v = new Array(256).fill(0);
      for (const w of text.toLowerCase().match(/[a-z]{3,}/g) ?? []) {
        const stem = w.replace(/(ing|ity|es|s)$/, "");
        let h = 0;
        for (const ch of stem) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        v[h % 256] += 1;
      }
      return v;
    });
  }

  // Gemini branch
  const model = config.models.embed;
  const res = await callGemini(`models/${model}:batchEmbedContents`, {
    requests: texts.map((text) => ({
      model: `models/${model}`,
      content: { parts: [{ text }] },
      taskType: "SEMANTIC_SIMILARITY",
    })),
  });
  const data = (await res.json()) as { embeddings: { values: number[] }[] };
  return data.embeddings.map((e) => e.values);
}

export async function listModels(): Promise<string[]> {
  return keyRotator.execute(async (apiKey) => {
    if (apiKey.startsWith("gsk_")) {
      const res = await fetch(`${GROQ_BASE}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) throw new GeminiError(`Groq ${res.status}`, res.status);
      const data = (await res.json()) as { data: { id: string }[] };
      return data.data.map((m) => m.id);
    }

    const res = await fetch(`${GEMINI_BASE}/models?pageSize=1000`, { headers: { "x-goog-api-key": apiKey } });
    if (!res.ok) throw new GeminiError(`Gemini ${res.status}`, res.status);
    const data = (await res.json()) as { models: { name: string }[] };
    return data.models.map((m) => m.name.replace(/^models\//, ""));
  });
}

export function getKeyStatus() {
  return keyRotator.getStatus();
}

export { keyRotator };

export function cosine(a: number[], b: number[]) {
  let dot = 0,
    na = 0,
    nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
