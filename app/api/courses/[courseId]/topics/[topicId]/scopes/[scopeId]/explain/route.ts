import { streamExplanation, suggestWikiTitles } from "@/lib/ai";
import { findSources } from "@/lib/references";
import { streamResponse } from "@/lib/server";
import { errorResponse, findScope, mutate, read } from "@/lib/store";

/** Streams the explanation for a scope (spec §9.7); "more" appends a deeper pass (spec §5.5). */
export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/explain">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const { mode = "start" } = (await req.json().catch(() => ({}))) as { mode?: "start" | "more" };
    const { course, topic, scope } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    if (mode === "start" && scope.explanation) return new Response(scope.explanation);
    if (mode === "more" && !scope.explanation) return Response.json({ error: "Start the scope first." }, { status: 400 });

    // Real references first (spec §5.2 accuracy): the model cites these as [n].
    // Best-effort and time-boxed; teaching continues without them. Videos are
    // looked up per section once its text exists (see ../videos).
    const sources =
      mode === "start"
        ? await suggestWikiTitles(course, topic, scope).then((titles) => findSources(course, topic, scope, titles))
        : (scope.sources ?? []);

    return streamResponse(streamExplanation(course, topic, scope, mode, sources), async (text) => {
      await mutate(
        (db) => {
          const { course, scope } = findScope(db, courseId, topicId, scopeId);
          if (mode === "start") {
            scope.explanation = text;
            scope.sources = sources;
          }
          else scope.more.push(text);
          // Starting a skipped concept un-skips it.
          if (scope.status === "not_started" || scope.status === "skipped") scope.status = "in_progress";
          course.lastVisited = { topicId, scopeId, at: new Date().toISOString() };
        },
        { courseId },
      );
    }, { "X-Sources": encodeURIComponent(JSON.stringify(sources)) });
  } catch (e) {
    return errorResponse(e);
  }
}
