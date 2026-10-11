import { embedTexts, streamThreadAnswer } from "@/lib/ai";
import { cosine, demoMode } from "@/lib/gemini";
import { newId, now } from "@/lib/ids";
import { cleanQuote } from "@/lib/quote";
import { cleanRefs, loadCourses, refContext, refKey, resolveRefs, threadRefs } from "@/lib/refs";
import { streamResponse } from "@/lib/server";
import { downloadImages, errorResponse, findCourse, findScope, getEmbeddings, mutate, read } from "@/lib/store";
import type { Course, RoutingSuggestion, Topic } from "@/lib/types";

// Threads (spec §5.4) with embedding-based routing (spec §5.1).
// The nudge fires only when another topic beats the current one by a margin;
// both thresholds are deliberately crude and meant to be tuned from real use.
const MARGIN = Number(process.env.NORTHPOLE_ROUTING_MARGIN ?? 0.03);
const MAX_IMAGES = 3;
const MIN_SCORE = demoMode() ? 0.1 : Number(process.env.NORTHPOLE_ROUTING_MIN ?? 0.55);

async function route(course: Course, topic: Topic, question: string): Promise<RoutingSuggestion | undefined> {
  if (course.topics.length < 2) return undefined;
  try {
    const vectors = await getEmbeddings(course.id);
    const current = vectors.get(topic.id);
    if (!current) return undefined;
    const [q] = await embedTexts([question]);
    const here = cosine(q, current);
    let best: { t: Topic; score: number } | undefined;
    for (const t of course.topics) {
      const v = vectors.get(t.id);
      if (t.id === topic.id || !v) continue;
      const score = cosine(q, v);
      if (!best || score > best.score) best = { t, score };
    }
    if (best && best.score >= MIN_SCORE && best.score - here > MARGIN) {
      return { topicId: best.t.id, topicTitle: best.t.title, score: Number(best.score.toFixed(3)), status: "suggested" };
    }
  } catch (e) {
    console.error("[northpole] routing failed", e);
  }
  return undefined;
}

/** Retrieval over context-dumping (spec §9.6): only the related topic's compact key points. */
function relatedContext(course: Course, topicId?: string) {
  const t = topicId ? course.topics.find((t) => t.id === topicId) : undefined;
  if (!t) return undefined;
  const points = (t.scopes ?? []).flatMap((s) => s.state?.key_points_covered ?? []).slice(0, 8);
  return { title: t.title, points };
}

export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/threads">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const body = (await req.json()) as { threadId?: string; question?: string; images?: string[]; quote?: unknown; refs?: unknown };
    const threadId = body.threadId;
    const attached = (body.images ?? []).filter((p) => typeof p === "string" && p.length < 300).slice(0, MAX_IMAGES);
    const quote = cleanQuote(body.quote);
    // An image or a selected passage on its own is a valid question.
    const question =
      body.question?.trim() ||
      (quote ? "Explain this part more simply." : attached.length ? "What does this image show, and how does it relate to this scope?" : "");
    if (!question) return Response.json({ error: "Empty question." }, { status: 400 });

    const { course, topic } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    const raw = cleanRefs(body.refs);
    const refs = raw.length ? resolveRefs(raw, await loadCourses(raw, course)) : [];
    // An explicit # reference says where the question points; no need to guess with routing.
    const routing = threadId || refs.length ? undefined : await route(course, topic, quote ? `${quote.text}\n${question}` : question);

    const id = threadId ?? newId("th");
    const db = await mutate(
      (db) => {
        const { scope } = findScope(db, courseId, topicId, scopeId);
        let thread = scope.threads.find((t) => t.id === id);
        if (!thread) {
          if (threadId) throw new Error("Thread not found");
          thread = { id, createdAt: now(), messages: [], routing };
          scope.threads.push(thread);
        }
        thread.messages.push({
          role: "user",
          text: question,
          at: now(),
          ...(attached.length ? { images: attached } : {}),
          ...(quote ? { quote } : {}),
          ...(refs.length ? { refs } : {}),
        });
        // Referenced topics become connections, so the thread also shows up over there.
        for (const r of refs) {
          if (!r.topicId || (r.courseId === courseId && r.topicId === topicId)) continue;
          const exists = db.connections.some((c) => c.threadId === id && c.via === "reference" && refKey({ ...c, courseId: c.toCourseId ?? c.courseId, topicId: c.toTopicId, scopeId: c.toScopeId }) === refKey(r));
          if (exists) continue;
          db.connections.push({
            id: newId("x"),
            courseId,
            fromTopicId: topicId,
            fromScopeId: scopeId,
            threadId: id,
            toTopicId: r.topicId,
            ...(r.courseId !== courseId ? { toCourseId: r.courseId, fromTitle: `${course.title} › ${topic.title}` } : {}),
            ...(r.scopeId ? { toScopeId: r.scopeId } : {}),
            via: "reference",
            question: thread.messages[0]?.text ?? question,
            createdAt: now(),
          });
        }
        return db;
      },
      { courseId },
    );

    const { scope } = findScope(db, courseId, topicId, scopeId);
    const thread = scope.threads.find((t) => t.id === id)!;
    const related = thread.routing?.status !== "dismissed" ? relatedContext(findCourse(db, courseId), thread.routing?.topicId) : undefined;
    // Context for every reference made in this thread so far, read fresh (the learner may have studied more since).
    const mentioned = threadRefs(thread.messages);
    const references = mentioned.length ? refContext(mentioned, await loadCourses(mentioned, findCourse(db, courseId)), courseId) : undefined;

    // Vision: send the thread's most recent images (the model accepts at most 3 per request).
    // Only the learner's own uploads go to the vision model, not generated polaroids.
    const recent = thread.messages.flatMap((m) => (m.role === "user" ? (m.images ?? []) : [])).slice(-MAX_IMAGES);
    const files = await downloadImages(recent);
    const images = new Map(recent.map((path, i) => [path, files[i]]));

    return streamResponse(
      streamThreadAnswer(course, topic, scope, thread, related, images, references),
      async (text) => {
        await mutate(
          (db) => {
            const { scope } = findScope(db, courseId, topicId, scopeId);
            scope.threads.find((t) => t.id === id)?.messages.push({ role: "model", text, at: now() });
          },
          { courseId },
        );
      },
      { "X-Thread-Id": id, "X-Routing": encodeURIComponent(JSON.stringify(routing ?? null)) },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
