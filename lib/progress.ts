import type { Course, RecallCard, Scope, Topic } from "./types";

// Pure helpers shared by server and client.

export const isComplete = (s: Scope) => s.status === "done" || s.status === "known";

export function topicState(t: Topic): "done" | "started" | "untouched" {
  if (!t.scopes || t.scopes.length === 0) return "untouched";
  if (t.scopes.every(isComplete)) return "done";
  return t.scopes.some((s) => s.status !== "not_started") ? "started" : "untouched";
}

/**
 * Course progress. Unexpanded topics count as one unit each, since their
 * scopes don't exist yet (lazy generation).
 */
export function courseProgress(c: Course) {
  let total = 0,
    done = 0;
  for (const t of c.topics) {
    if (!t.scopes) {
      total += 1;
      continue;
    }
    total += t.scopes.length;
    done += t.scopes.filter(isComplete).length;
  }
  return total ? Math.round((done / total) * 100) : 0;
}

/** First topic that isn't finished, and its first unfinished scope. */
export function resumePoint(c: Course): { topic: Topic; scope?: Scope } | null {
  if (c.lastVisited) {
    const t = c.topics.find((t) => t.id === c.lastVisited!.topicId);
    if (t && topicState(t) !== "done") {
      const s = t.scopes?.find((s) => s.id === c.lastVisited!.scopeId && !isComplete(s)) ?? t.scopes?.find((s) => !isComplete(s));
      return { topic: t, scope: s };
    }
  }
  const t = c.topics.find((t) => topicState(t) !== "done");
  if (!t) return null;
  return { topic: t, scope: t.scopes?.find((s) => !isComplete(s)) };
}

export type NextAction =
  | { kind: "review"; count: number }
  | { kind: "continue"; courseId: string; courseTitle: string; topicId: string; topicTitle: string; scopeTitle?: string }
  | { kind: "new" };

/** Rule-based "what's next" (spec §6, §9.9): due reviews first, then the next incomplete topic. */
export function nextAction(courses: Course[], dueCards: RecallCard[]): NextAction {
  if (dueCards.length) return { kind: "review", count: dueCards.length };
  const active = courses
    .filter((c) => c.status === "active")
    .sort((a, b) => (b.lastVisited?.at ?? b.createdAt).localeCompare(a.lastVisited?.at ?? a.createdAt));
  for (const c of active) {
    const r = resumePoint(c);
    if (r)
      return {
        kind: "continue",
        courseId: c.id,
        courseTitle: c.title,
        topicId: r.topic.id,
        topicTitle: r.topic.title,
        scopeTitle: r.scope?.title,
      };
  }
  return { kind: "new" };
}
