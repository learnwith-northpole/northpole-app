import "server-only";
import { newId, now } from "./ids";
import { MAX_NOTE_LINKS, linksInText, plainNote } from "./noteLinks";
import { read } from "./store";
import type { Course, DB, Message, Note, NoteLink, Ref, Scope, Topic } from "./types";

// # references: a question can point at up to 3 parts of the learner's own
// learning (a course, a topic or a concept, in this course or another). Each
// level sends a bounded amount of context, so answers stay fast and the
// free-tier token limits hold.

export const MAX_REFS = 3;
const BUDGET = 7000;

type RawRef = Pick<Ref, "courseId" | "topicId" | "scopeId">;
const id = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length < 100 ? v : undefined);
export const refKey = (r: RawRef) => [r.courseId, r.topicId ?? "", r.scopeId ?? ""].join("/");

/** Well-formed, de-duplicated references from request input. */
export function cleanRefs(input: unknown): RawRef[] {
  if (!Array.isArray(input)) return [];
  const out = new Map<string, RawRef>();
  for (const r of input) {
    const courseId = id(r?.courseId);
    if (!courseId) continue;
    const topicId = id(r.topicId);
    const ref = { courseId, topicId, scopeId: topicId ? id(r.scopeId) : undefined };
    out.set(refKey(ref), ref);
  }
  return [...out.values()].slice(0, MAX_REFS);
}

/** Loads the courses these refs point into (the current one is passed in, already loaded). */
export async function loadCourses(refs: RawRef[], current: Course): Promise<Map<string, Course>> {
  const courses = new Map([[current.id, current]]);
  const others = [...new Set(refs.map((r) => r.courseId))].filter((c) => c !== current.id);
  const loaded = await Promise.all(others.map((courseId) => read({ courseId }).then((db) => db.courses[0], () => undefined)));
  for (const c of loaded) if (c) courses.set(c.id, c);
  return courses;
}

/** Refs that still exist, with their titles filled in. */
export function resolveRefs(refs: RawRef[], courses: Map<string, Course>): Ref[] {
  return refs.flatMap((r) => {
    const course = courses.get(r.courseId);
    if (!course) return [];
    const topic = r.topicId ? course.topics.find((t) => t.id === r.topicId) : undefined;
    if (r.topicId && !topic) return [];
    const scope = r.scopeId ? topic?.scopes?.find((s) => s.id === r.scopeId) : undefined;
    if (r.scopeId && !scope) return [];
    const ref: Ref = { courseId: course.id, path: [course.title, ...(topic ? [topic.title] : []), ...(scope ? [scope.title] : [])] };
    if (topic) ref.topicId = topic.id;
    if (scope) ref.scopeId = scope.id;
    return [ref];
  });
}

/** Every distinct ref made so far in a thread (follow-ups keep the earlier ones in view). */
export function threadRefs(messages: Message[]): Ref[] {
  const all = new Map<string, Ref>();
  for (const m of messages) for (const r of m.refs ?? []) all.set(refKey(r), r);
  return [...all.values()];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** What the model is told about each reference: more detail the narrower the reference. */
export function refContext(refs: Ref[], courses: Map<string, Course>, currentCourseId: string): string {
  const blocks = refs.flatMap((r) => {
    const course = courses.get(r.courseId);
    if (!course) return [];
    const label = `#${(r.courseId === currentCourseId ? r.path.slice(1) : r.path).join(" › ") || course.title}`;
    const from = r.courseId === currentCourseId ? "" : ` (from the learner's other course "${course.title}")`;
    const topic = r.topicId ? course.topics.find((t) => t.id === r.topicId) : undefined;
    const scope = r.scopeId ? topic?.scopes?.find((s) => s.id === r.scopeId) : undefined;

    if (topic && scope) {
      const taught = [scope.explanation, ...scope.more].join("\n\n").trim();
      return [
        `${label} - a concept in the topic "${topic.title}"${from}: ${scope.brief}\n` +
          (taught ? `What the learner was taught:\n${clip(taught, 1800)}` : "The learner hasn't studied this concept yet - say so, and keep it brief."),
      ];
    }
    if (topic) {
      const concepts = (topic.scopes ?? []).slice(0, 12).map((s) => `- ${s.title}: ${s.brief}${s.explanation ? "" : " (not studied yet)"}`);
      const points = (topic.scopes ?? []).flatMap((s) => s.state?.key_points_covered ?? []).slice(0, 10);
      return [
        `${label} - a topic${from}: ${topic.summary}\n` +
          (concepts.length ? `Its concepts:\n${concepts.join("\n")}` : "The learner hasn't opened this topic yet.") +
          (points.length ? `\nKey points the learner has covered there:\n${points.map((p) => `- ${p}`).join("\n")}` : ""),
      ];
    }
    const topics = course.topics.slice(0, 30).map((t, i) => `${i + 1}. ${t.title}: ${t.summary}`);
    return [`${label} - a whole course${from} (${course.subject}, ${course.aptitude} level). Its roadmap:\n${topics.join("\n")}`];
  });
  return clip(blocks.join("\n\n"), BUDGET);
}

// ---------------------------------------------------------------- note links

/** Note links from request input that are well formed and still used in the text. */
export function cleanNoteLinks(input: unknown, text: string): NoteLink[] {
  if (!Array.isArray(input)) return [];
  const links = input.flatMap((l): NoteLink[] => {
    const courseId = id(l?.courseId);
    const label = typeof l?.label === "string" ? l.label.trim().slice(0, 160) : "";
    if (!courseId || !label) return [];
    const topicId = id(l.topicId);
    return [{ label, courseId, ...(topicId ? { topicId } : {}), ...(topicId && id(l.scopeId) ? { scopeId: id(l.scopeId) } : {}) }];
  });
  return linksInText(text, links).slice(0, MAX_NOTE_LINKS);
}

/** Drops links whose target no longer exists (a deleted course, topic or concept). */
export async function existingLinks(links: NoteLink[], current: Course): Promise<NoteLink[]> {
  if (!links.length) return links;
  const courses = await loadCourses(links, current);
  const live = new Set(resolveRefs(links, courses).map(refKey));
  return links.filter((l) => live.has(refKey(l)));
}

/**
 * Keeps a note's connections in step with its links: one "note" connection
 * per link, so the target shows "Linked from" (even in another course).
 */
export function syncNoteConnections(db: DB, course: Course, topic: Topic, scope: Scope, note: Note | null, noteId: string) {
  db.connections = db.connections.filter((c) => !(c.via === "note" && c.noteId === noteId));
  if (!note) return;
  const snippet = plainNote(note.text).replace(/\s+/g, " ").trim().slice(0, 140) || note.quote?.text.slice(0, 140) || "A note";
  for (const l of note.links ?? []) {
    if (l.courseId === course.id && l.topicId === topic.id && l.scopeId === scope.id) continue;
    db.connections.push({
      id: newId("x"),
      courseId: course.id,
      fromTopicId: topic.id,
      fromScopeId: scope.id,
      threadId: "",
      ...(l.topicId ? { toTopicId: l.topicId } : {}),
      ...(l.courseId !== course.id ? { toCourseId: l.courseId } : {}),
      ...(l.scopeId ? { toScopeId: l.scopeId } : {}),
      via: "note",
      noteId,
      fromTitle: `${course.title} › ${topic.title} › ${scope.title}`,
      question: snippet,
      createdAt: now(),
    });
  }
}
