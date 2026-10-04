import "server-only";
import { embedTexts, topicEmbeddingText } from "./ai";
import { isDue } from "./sm2";
import { getEmbeddings, saveEmbeddings } from "./store";
import type { Course, DB } from "./types";

export const ERROR_MARK = "\u0000ERROR:";

/**
 * Streams text to the client and calls `onDone` with the full text once the
 * model finishes. Errors mid-stream are sent inline after ERROR_MARK.
 */
export function streamResponse(gen: AsyncGenerator<string>, onDone: (text: string) => Promise<void>, headers: Record<string, string> = {}) {
  const encoder = new TextEncoder();
  let full = "";
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of gen) {
          full += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
        await onDone(full);
      } catch (e) {
        console.error("[northpole] stream", e);
        if (full) await onDone(full).catch(() => undefined);
        controller.enqueue(encoder.encode(`${ERROR_MARK}${e instanceof Error ? e.message : String(e)}`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

/** Fill in any missing topic embeddings for a course (routing, spec §5.1). Non-fatal. */
export async function refreshEmbeddings(course: Course) {
  try {
    const have = await getEmbeddings(course.id);
    const missing = course.topics.filter((t) => !have.has(t.id));
    if (!missing.length) return;
    const vectors = await embedTexts(missing.map(topicEmbeddingText));
    await saveEmbeddings(
      course.id,
      missing.map((t, i) => ({ topicId: t.id, embedding: vectors[i] })),
    );
  } catch (e) {
    console.error("[northpole] embeddings failed; routing disabled until next refresh", e);
  }
}

export function dueCards(db: DB) {
  const live = db.cards.filter((card) => db.courses.some((c) => c.id === card.courseId));
  return live.filter((c) => isDue(c)).sort((a, b) => a.due.localeCompare(b.due));
}

export function nextDueDate(db: DB) {
  const upcoming = db.cards.filter((c) => !isDue(c)).sort((a, b) => a.due.localeCompare(b.due));
  return upcoming[0]?.due ?? null;
}
