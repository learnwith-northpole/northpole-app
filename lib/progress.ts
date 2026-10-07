import type { Course, RecallCard, Scope, Topic } from "./types";

// Pure helpers shared by server and client.

/** Learned: explained and moved past, or marked "I know this". */
export const isComplete = (s: Scope) => s.status === "done" || s.status === "known";
/** Deliberately passed over with Next, without learning it. */
export const isSkipped = (s: Scope) => s.status === "skipped";
/** Nothing left to do right now: learned or skipped. */
export const isSettled = (s: Scope) => isComplete(s) || isSkipped(s);

/** "skipped" = every concept settled, but some were skipped rather than learned. */
export function topicState(t: Topic): "done" | "skipped" | "started" | "untouched" {
  if (!t.scopes || t.scopes.length === 0) return "untouched";
  if (t.scopes.every(isComplete)) return "done";
  if (t.scopes.every(isSettled)) return "skipped";
  return t.scopes.some((s) => s.status !== "not_started") ? "started" : "untouched";
}

const finished = (t: Topic) => {
  const state = topicState(t);
  return state === "done" || state === "skipped";
};

/**
 * Course progress split into learned and skipped. Unexpanded topics count as
 * one unit each, since their scopes don't exist yet (lazy generation).
 */
export function courseBreakdown(c: Course) {
  let total = 0,
    done = 0,
    skipped = 0;
  for (const t of c.topics) {
    if (!t.scopes) {
      total += 1;
      continue;
    }
    total += t.scopes.length;
    done += t.scopes.filter(isComplete).length;
    skipped += t.scopes.filter(isSkipped).length;
  }
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return { total, done, skipped, donePct: pct(done), skippedPct: pct(skipped) };
}

export const courseProgress = (c: Course) => courseBreakdown(c).donePct;

/** Every topic opened and every concept learned or skipped: ready to level up. */
export const courseFinished = (c: Course) => c.status === "active" && c.topics.length > 0 && c.topics.every(finished);

/** First topic that isn't finished, and its first concept still to learn (skipped ones are passed over). */
export function resumePoint(c: Course): { topic: Topic; scope?: Scope } | null {
  if (c.lastVisited) {
    const t = c.topics.find((t) => t.id === c.lastVisited!.topicId);
    if (t && !finished(t)) {
      const s = t.scopes?.find((s) => s.id === c.lastVisited!.scopeId && !isSettled(s)) ?? t.scopes?.find((s) => !isSettled(s));
      return { topic: t, scope: s };
    }
  }
  const t = c.topics.find((t) => !finished(t));
  if (!t) return null;
  return { topic: t, scope: t.scopes?.find((s) => !isSettled(s)) };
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
