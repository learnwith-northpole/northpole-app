import { suggestNoteLinks } from "@/lib/ai";
import { nodeKey, outlineCandidates } from "@/lib/graph";
import { linkKey, plainNote } from "@/lib/noteLinks";
import { NotFound, errorResponse, findScope, mutate, read } from "@/lib/store";
import type { NoteSuggestion } from "@/lib/types";

/**
 * AI-suggested links for a note: up to 2 courses, topics or concepts it
 * connects to, across all the learner's courses. Looked for once per note
 * text (editing the text clears them) and saved, so it costs one fast-model
 * call per note version.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/notes/[noteId]/suggest">) {
  try {
    const { courseId, topicId, scopeId, noteId } = await ctx.params;
    const db = await read();
    const { course, topic, scope } = findScope(db, courseId, topicId, scopeId);
    const note = scope.notes?.find((n) => n.id === noteId);
    if (!note) throw new NotFound(`note ${noteId}`);
    if (note.suggestions) return Response.json({ suggestions: note.suggestions });

    const text = [note.quote?.text, plainNote(note.text)].filter(Boolean).join("\n\n").trim();
    let suggestions: NoteSuggestion[] = [];
    if (text.length >= 25) {
      const linked = new Set((note.links ?? []).map((l) => nodeKey(l.courseId, l.topicId, l.scopeId)));
      const here = nodeKey(course.id, topic.id, scope.id);
      const items = outlineCandidates(db, (key) => key === here || key === nodeKey(course.id, topic.id) || linked.has(key));
      try {
        const picks = await suggestNoteLinks(`${course.title} › ${topic.title} › ${scope.title}`, text, items.map((i) => i.line));
        suggestions = picks.map(({ index, reason }) => {
          const i = items[index];
          // Labels read like the # picker's: other courses keep their name.
          const label = (i.courseId === course.id ? i.path.slice(1) : i.path).join(" › ");
          return { label, reason, courseId: i.courseId, ...(i.topicId ? { topicId: i.topicId } : {}), ...(i.scopeId ? { scopeId: i.scopeId } : {}) };
        });
      } catch (e) {
        // Not saved, so it's tried again next time.
        console.error("[northpole] note link suggestions failed", e);
        return Response.json({ suggestions: [] });
      }
    }

    await mutate(
      (db) => {
        const n = findScope(db, courseId, topicId, scopeId).scope.notes?.find((n) => n.id === noteId);
        // Only if the text didn't change in the meantime.
        if (n && n.text === note.text && !n.suggestions) n.suggestions = suggestions.filter((s) => !(n.links ?? []).some((l) => linkKey(l) === linkKey(s)));
      },
      { courseId },
    );
    return Response.json({ suggestions });
  } catch (e) {
    return errorResponse(e);
  }
}
