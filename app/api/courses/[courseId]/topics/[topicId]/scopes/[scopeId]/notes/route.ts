import { newId, now } from "@/lib/ids";
import { NOTE_MAX, cleanQuote } from "@/lib/quote";
import { cleanNoteLinks, existingLinks, syncNoteConnections } from "@/lib/refs";
import { errorResponse, findScope, mutate, read } from "@/lib/store";
import type { Note } from "@/lib/types";

// Notes: the learner's own writing on a scope. Saved as-is - no AI call.
// "#[label]" links in the text become connections, so their targets show
// "Linked from" this note.
const MAX_IMAGES = 3;

export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/notes">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const body = (await req.json()) as { text?: string; images?: string[]; quote?: unknown; links?: unknown };
    const text = (body.text ?? "").trim().slice(0, NOTE_MAX);
    const images = (body.images ?? []).filter((p) => typeof p === "string" && p.length < 300).slice(0, MAX_IMAGES);
    const quote = cleanQuote(body.quote);
    if (!text && !images.length && !quote) return Response.json({ error: "Empty note." }, { status: 400 });
    const { course } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    const links = await existingLinks(cleanNoteLinks(body.links, text), course);

    const note: Note = {
      id: newId("n"),
      text,
      createdAt: now(),
      ...(images.length ? { images } : {}),
      ...(quote ? { quote } : {}),
      ...(links.length ? { links } : {}),
    };
    await mutate(
      (db) => {
        const { course, topic, scope } = findScope(db, courseId, topicId, scopeId);
        (scope.notes ??= []).push(note);
        syncNoteConnections(db, course, topic, scope, note, note.id);
      },
      { courseId },
    );
    return Response.json({ note });
  } catch (e) {
    return errorResponse(e);
  }
}
