import { newId, now } from "@/lib/ids";
import { errorResponse, findCourse, findScope, imagesIn, mutate, removeImages } from "@/lib/store";

/**
 * Turns a thread into a Connection linked to both topics, or dismisses the
 * routing annotation (spec §5.1, §5.4). `toTopicId` allows connecting manually.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/threads/[threadId]">) {
  try {
    const { courseId, topicId, scopeId, threadId } = await ctx.params;
    const { action, toTopicId } = (await req.json()) as { action: "connect" | "dismiss" | "disconnect"; toTopicId?: string };
    const result = await mutate((db) => {
      const { course, scope } = findScope(db, courseId, topicId, scopeId);
      const thread = scope.threads.find((t) => t.id === threadId);
      if (!thread) throw new Error("Thread not found");

      if (action === "dismiss" && thread.routing) thread.routing.status = "dismissed";

      if (action === "disconnect") {
        db.connections = db.connections.filter((c) => c.threadId !== threadId || c.via === "reference");
        if (thread.routing) thread.routing.status = "dismissed";
      }

      if (action === "connect") {
        const target = toTopicId ?? thread.routing?.topicId;
        const to = course.topics.find((t) => t.id === target);
        if (!to || to.id === topicId) throw new Error("Pick a different topic to connect to.");
        thread.routing = { topicId: to.id, topicTitle: to.title, score: thread.routing?.score ?? 0, status: "connected" };
        db.connections = db.connections.filter((c) => c.threadId !== threadId || c.via === "reference");
        db.connections.push({
          id: newId("x"),
          courseId,
          fromTopicId: topicId,
          fromScopeId: scopeId,
          threadId,
          toTopicId: to.id,
          question: thread.messages.find((m) => m.role === "user")?.text ?? "",
          createdAt: now(),
        });
      }
      return { thread, connections: db.connections, course: findCourse(db, courseId) };
    }, { courseId });
    return Response.json({ thread: result.thread, connections: result.connections });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/threads/[threadId]">) {
  try {
    const { courseId, topicId, scopeId, threadId } = await ctx.params;
    const images = await mutate((db) => {
      const { scope } = findScope(db, courseId, topicId, scopeId);
      const removed = scope.threads.filter((t) => t.id === threadId);
      scope.threads = scope.threads.filter((t) => t.id !== threadId);
      db.connections = db.connections.filter((c) => c.threadId !== threadId);
      return imagesIn(removed);
    }, { courseId });
    await removeImages(images);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
