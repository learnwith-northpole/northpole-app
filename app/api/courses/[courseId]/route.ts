import { newId, now } from "@/lib/ids";
import { refreshEmbeddings } from "@/lib/server";
import { countDue, deleteEmbeddings, errorResponse, findCourse, imagesInScopes, mutate, read, removeImages } from "@/lib/store";
import type { Topic } from "@/lib/types";

export async function GET(_req: Request, ctx: RouteContext<"/api/courses/[courseId]">) {
  try {
    const { courseId } = await ctx.params;
    const [db, dueCount] = await Promise.all([read({ courseId }), countDue()]);
    return Response.json({ course: findCourse(db, courseId), connections: db.connections, dueCount });
  } catch (e) {
    return errorResponse(e);
  }
}

interface Patch {
  title?: string;
  tagline?: string;
  /** Full ordered topic list: existing ids are kept, missing ids are removed, no id = new. */
  topics?: { id?: string; title: string; summary: string }[];
  activate?: boolean;
  lastVisited?: { topicId: string; scopeId?: string };
}

/** Edit the roadmap (spec §4.2, §4.3, §5.5), activate a draft, or record the resume point. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/courses/[courseId]">) {
  try {
    const { courseId } = await ctx.params;
    const patch = (await req.json()) as Patch;
    let stale: string[] = [];
    let orphanedImages: string[] = [];
    const course = await mutate(
      (db) => {
        const course = findCourse(db, courseId);
        stale = [];
        orphanedImages = [];
        if (patch.title?.trim()) course.title = patch.title.trim();
        if (patch.tagline !== undefined) course.tagline = patch.tagline.trim();
        if (patch.topics) {
          const byId = new Map(course.topics.map((t) => [t.id, t]));
          const next: Topic[] = patch.topics
            .filter((t) => t.title.trim())
            .map((t) => {
              const existing = t.id ? byId.get(t.id) : undefined;
              if (!existing) return { id: newId("t"), title: t.title.trim(), summary: t.summary.trim(), scopes: null };
              if (existing.title !== t.title.trim() || existing.summary !== t.summary.trim()) stale.push(existing.id);
              return { ...existing, title: t.title.trim(), summary: t.summary.trim() };
            });
          if (!next.length) throw new Error("A course needs at least one topic.");
          const kept = new Set(next.map((t) => t.id));
          const removed = course.topics.filter((t) => !kept.has(t.id));
          stale.push(...removed.map((t) => t.id));
          orphanedImages = imagesInScopes(removed.flatMap((t) => t.scopes ?? []));
          course.topics = next;
          db.cards = db.cards.filter((c) => kept.has(c.topicId));
          // Only check the end of each connection that's in this course (the other may be in another course).
          db.connections = db.connections.filter(
            (c) =>
              (c.courseId !== courseId || kept.has(c.fromTopicId)) &&
              ((c.toCourseId ?? c.courseId) !== courseId || c.toTopicId === undefined || kept.has(c.toTopicId)),
          );
          if (course.lastVisited && !kept.has(course.lastVisited.topicId)) course.lastVisited = null;
        }
        if (patch.activate) course.status = "active";
        if (patch.lastVisited) course.lastVisited = { ...patch.lastVisited, at: now() };
        return course;
      },
      { courseId },
    );
    // Renamed or removed topics need fresh embeddings for routing.
    await deleteEmbeddings(courseId, stale);
    await removeImages(orphanedImages);
    if (course.status === "active" && (patch.activate || patch.topics)) await refreshEmbeddings(course);
    return Response.json({ course });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Deleting a course cascades to its cards, connections and embeddings in the database. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/courses/[courseId]">) {
  try {
    const { courseId } = await ctx.params;
    const images = await mutate(
      (db) => {
        const course = findCourse(db, courseId);
        db.courses = db.courses.filter((c) => c.id !== courseId);
        db.cards = [];
        db.connections = [];
        return imagesInScopes(course.topics.flatMap((t) => t.scopes ?? []));
      },
      { courseId },
    );
    await removeImages(images);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
