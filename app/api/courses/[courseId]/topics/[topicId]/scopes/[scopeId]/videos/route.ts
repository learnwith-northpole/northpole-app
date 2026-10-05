import { findVideos } from "@/lib/references";
import { errorResponse, findScope, mutate, read } from "@/lib/store";

/**
 * Looks up videos for a scope that was explained before videos existed.
 * Saved once per scope, so each scope costs at most one YouTube search.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/videos">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const { course, scope } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    if (scope.videos) return Response.json({ videos: scope.videos });

    const videos = await findVideos(course, scope);
    // null = no API key or lookup failed: don't save, so it's retried once a key is set.
    if (videos) {
      await mutate(
        (db) => {
          findScope(db, courseId, topicId, scopeId).scope.videos = videos;
        },
        { courseId },
      );
    }
    return Response.json({ videos: videos ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}
