import { generateLevelUpRoadmap } from "@/lib/ai";
import { newId, now } from "@/lib/ids";
import { courseFinished, isComplete, isSkipped } from "@/lib/progress";
import { LEVEL_NAME } from "@/lib/prompts";
import { errorResponse, findCourse, mutate, read } from "@/lib/store";
import type { Aptitude, Course, RecallCard } from "@/lib/types";

// Roadmap generation uses the best model and can take a while.
export const maxDuration = 60;

const NEXT: Partial<Record<Aptitude, Aptitude>> = { beginner: "intermediate", intermediate: "advanced" };

/** Latest review score per concept (1-5). */
function latestScores(cards: RecallCard[]) {
  const best = new Map<string, number>();
  for (const c of cards) {
    const last = c.history.at(-1);
    if (!last) continue;
    // A concept is as weak as its weakest recent answer.
    best.set(c.scopeId, Math.min(best.get(c.scopeId) ?? 5, last.score));
  }
  return best;
}

/** A compact learning record for the prompt: what was learned, skipped, and weak in review. */
function learningRecord(course: Course, cards: RecallCard[]) {
  const scores = latestScores(cards);
  const lines: string[] = [];
  const weak: string[] = [];
  for (const t of course.topics) {
    const parts = (t.scopes ?? []).map((s) => {
      const score = scores.get(s.id);
      if (score !== undefined && score <= 3) weak.push(`${s.title} (${t.title})`);
      const tag = isSkipped(s) ? "skipped" : s.status === "known" ? "already knew" : isComplete(s) ? "learned" : "not finished";
      const points = (s.state?.key_points_covered ?? []).slice(0, 2).join("; ");
      return `  - ${s.title} [${tag}${score !== undefined ? `, review ${score}/5` : ""}]${points ? `: ${points}` : ""}`;
    });
    lines.push(`- ${t.title}${parts.length ? `\n${parts.join("\n")}` : ""}`);
  }
  return {
    text: `${lines.join("\n").slice(0, 3500)}\n\nWeak in review (scored 3 or below): ${weak.length ? weak.join(", ") : "none"}`,
    weak,
  };
}

/**
 * "Level up": a next-level course (Beginner → Intermediate → Advanced) built
 * from what the learner did in this one. Created as an editable draft roadmap.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/courses/[courseId]/level-up">) {
  try {
    const { courseId } = await ctx.params;
    const db = await read({ courseId });
    const course = findCourse(db, courseId);

    // Already levelled up: open that course instead of making another.
    if (course.nextCourseId) {
      const existing = (await read({ courseId: course.nextCourseId })).courses[0];
      if (existing) return Response.json({ course: existing });
    }
    const next = NEXT[course.aptitude];
    if (!next) return Response.json({ error: "This course is already at the advanced level." }, { status: 400 });
    if (!courseFinished(course)) return Response.json({ error: "Finish this course first - every concept learned or skipped." }, { status: 400 });

    const record = learningRecord(course, db.cards);
    const draft = await generateLevelUpRoadmap(course, next, record.text);
    const base = course.title.replace(/\s*·\s*(Beginner|Intermediate|Advanced)$/i, "").trim();
    const learned = course.topics.flatMap((t) => t.scopes ?? []).filter(isComplete).length;

    const created: Course = {
      id: newId("c"),
      subject: course.subject,
      title: `${draft.title?.trim() || base} · ${LEVEL_NAME[next]}`,
      tagline: draft.tagline || "",
      aptitude: next,
      aptitudeNote:
        `Finished the ${LEVEL_NAME[course.aptitude]} course "${base}" (${learned} concepts learned).` +
        (record.weak.length ? ` Weak spots to reinforce: ${record.weak.slice(0, 6).join(", ")}.` : ""),
      ...(course.goal ? { goal: course.goal } : {}),
      basedOn: { courseId: course.id, title: course.title, aptitude: course.aptitude },
      status: "draft",
      topics: draft.topics.map((t) => ({ id: newId("t"), title: t.title, summary: t.summary, scopes: null })),
      createdAt: now(),
      lastVisited: null,
    };
    await mutate((db) => void db.courses.push(created), { courseId: created.id });
    await mutate(
      (db) => {
        findCourse(db, courseId).nextCourseId = created.id;
      },
      { courseId },
    );
    return Response.json({ course: created });
  } catch (e) {
    return errorResponse(e);
  }
}
