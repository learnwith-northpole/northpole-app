import type { Quote } from "./types";

// Limits for selected passages, shared by the browser (trimming a selection)
// and the API (validating what's saved).
export const QUOTE_MAX = 500;
export const CONTEXT_MAX = 800;
export const NOTE_MAX = 10_000;

const SOURCES = new Set<Quote["source"]>(["lesson", "answer", "note"]);

/** A safe Quote from request input, or undefined. */
export function cleanQuote(input: unknown): Quote | undefined {
  if (!input || typeof input !== "object") return undefined;
  const q = input as Partial<Quote>;
  const text = typeof q.text === "string" ? q.text.trim().slice(0, QUOTE_MAX) : "";
  if (!text) return undefined;
  const context = typeof q.context === "string" ? q.context.trim().slice(0, CONTEXT_MAX) : "";
  return { text, source: SOURCES.has(q.source as Quote["source"]) ? (q.source as Quote["source"]) : "lesson", ...(context && context !== text ? { context } : {}) };
}
