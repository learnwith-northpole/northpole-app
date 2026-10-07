import { summarizeScope } from "@/lib/ai";
import { newId, now } from "@/lib/ids";
import { initialCard } from "@/lib/sm2";
import { countDue, errorResponse, findCourse, findScope, mutate, read } from "@/lib/store";

/**
 * Marks a scope done (learner moved on) or known ("I know this", spec §5.5).
 * Writes the compact state (§9.2) and creates the scope's recall card (§5.6).
 * Known scopes are due immediately, so the claim gets checked.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/complete">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const { how } = (await req.json()) as { how: "done" | "known" | "skipped" };
    if (how !== "done" && how !== "known" && how !== "skipped") return Response.json({ error: "bad `how`" }, { status: 400 });

    // Skipped: passed over with Next before starting. No summary or recall card -
    // nothing was learned. Never downgrades a concept that was started or learned.
    if (how === "skipped") {
      const db = await mutate(
        (db) => {
          const { scope } = findScope(db, courseId, topicId, scopeId);
          if (scope.status === "not_started") scope.status = "skipped";
          return db;
        },
        { courseId },
      );
      return Response.json({ course: findCourse(db, courseId), dueCount: await countDue() });
    }

    const db0 = await read({ courseId });
    const { course, topic, scope } = findScope(db0, courseId, topicId, scopeId);
    const hasCard = db0.cards.some((c) => c.scopeId === scopeId);
    const effective = how === "done" && !scope.explanation ? "known" : how;

    // Re-summarize only when there's something new to capture.
    const needsSummary = !hasCard || !scope.state;
    const summary = needsSummary ? await summarizeScope(course, topic, scope, effective) : null;

    const db = await mutate(
      (db) => {
        const { scope } = findScope(db, courseId, topicId, scopeId);
        if (scope.status !== "done") scope.status = effective;
        if (summary) scope.state = summary.state;
        if (summary && !db.cards.some((c) => c.scopeId === scopeId)) {
          db.cards.push({
            id: newId("r"),
            courseId,
            topicId,
            scopeId,
            question: summary.question,
            answerGuide: summary.answerGuide,
            ...initialCard(effective === "known" ? 0 : 1),
            createdAt: now(),
            history: [],
          });
        }
        return db;
      },
      { courseId },
    );
    // The new card may already be due ("I know this"), so the sidebar count refreshes too.
    return Response.json({ course: findCourse(db, courseId), dueCount: await countDue() });
  } catch (e) {
    return errorResponse(e);
  }
}
