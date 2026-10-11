import { findSectionVideos, youtubeConfigured } from "@/lib/references";
import { errorResponse, findScope, mutate, read } from "@/lib/store";

/**
 * Videos for one section of a lesson: `section` is "main" (the first
 * explanation) or the index of an "Explain more" section. Chosen from that
 * section's own text, saved once, so each section costs at most one lookup.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/videos">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const { section = "main" } = (await req.json().catch(() => ({}))) as { section?: "main" | number };
    const { course, topic, scope } = findScope(await read({ courseId }), courseId, topicId, scopeId);

    const followUp = section !== "main";
    const index = followUp ? Number(section) : -1;
    if (followUp && !(Number.isInteger(index) && index >= 0 && index < scope.more.length))
      return Response.json({ error: "No such section." }, { status: 400 });
    const saved = followUp ? scope.watchMore?.[index] : scope.watch;
    if (saved) return Response.json({ configured: true, watch: saved });

    const text = followUp ? scope.more[index] : scope.explanation;
    const watch = await findSectionVideos(course, topic, scope, text, followUp);
    // null = no API key, or YouTube/quota failed: don't save, so it's retried later.
    if (watch) {
      await mutate(
        (db) => {
          const { scope } = findScope(db, courseId, topicId, scopeId);
          if (followUp) (scope.watchMore ??= {})[index] = watch;
          else scope.watch = watch;
        },
        { courseId },
      );
    }
    return Response.json({ configured: youtubeConfigured(), watch });
  } catch (e) {
    return errorResponse(e);
  }
}
