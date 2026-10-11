import { embedTexts, generateScopes, topicEmbeddingText } from "@/lib/ai";
import { newId } from "@/lib/ids";
import { errorResponse, findTopic, mutate, read, saveEmbeddings } from "@/lib/store";
import type { Scope } from "@/lib/types";

// Lazy scope generation (spec §9.5): runs when the learner first opens a topic.
// Regeneration is allowed only while the topic has no progress (spec §4.3).

const inflight = new Map<string, Promise<void>>();

function hasProgress(scopes: Scope[] | null) {
  return !!scopes?.some((s) => s.status !== "not_started" || s.threads.length > 0 || !!s.notes?.length);
}

export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes">) {
  try {
    const { courseId, topicId } = await ctx.params;
    const { regenerate } = (await req.json().catch(() => ({}))) as { regenerate?: boolean };

    const { topic } = findTopic(await read({ courseId }), courseId, topicId);
    if (regenerate && hasProgress(topic.scopes)) {
      return Response.json({ error: "This topic already has progress, so its scopes are locked." }, { status: 409 });
    }

    if (!topic.scopes || regenerate) {
      let job = inflight.get(topicId);
      if (!job) {
        job = (async () => {
          const { course, topic } = findTopic(await read({ courseId }), courseId, topicId);
          const generated = await generateScopes(course, topic);
          const scopes: Scope[] = generated.map((s) => ({
            id: newId("s"),
            title: s.title,
            brief: s.brief,
            status: "not_started",
            explanation: "",
            more: [],
            threads: [],
          }));
          let embedding: number[] | undefined;
          try {
            [embedding] = await embedTexts([topicEmbeddingText({ ...topic, scopes })]);
          } catch (e) {
            console.error("[northpole] topic embedding failed", e);
          }
          await mutate(
            (db) => {
              findTopic(db, courseId, topicId).topic.scopes = scopes;
            },
            { courseId },
          );
          if (embedding) await saveEmbeddings(courseId, [{ topicId, embedding }]);
        })().finally(() => inflight.delete(topicId));
        inflight.set(topicId, job);
      }
      await job;
    }
    const { course } = findTopic(await read({ courseId }), courseId, topicId);
    return Response.json({ course });
  } catch (e) {
    return errorResponse(e);
  }
}
