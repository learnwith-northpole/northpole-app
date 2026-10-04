import { streamExplanation } from "@/lib/ai";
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

    return streamResponse(streamExplanation(course, topic, scope, mode), async (text) => {
      await mutate(
        (db) => {
          const { course, scope } = findScope(db, courseId, topicId, scopeId);
          if (mode === "start") scope.explanation = text;
          else scope.more.push(text);
          if (scope.status === "not_started") scope.status = "in_progress";
          course.lastVisited = { topicId, scopeId, at: new Date().toISOString() };
        },
        { courseId },
      );
    });
  } catch (e) {
    return errorResponse(e);
  }
}
