import { now } from "@/lib/ids";
import { linkKey } from "@/lib/noteLinks";
import { NOTE_MAX } from "@/lib/quote";
import { cleanNoteLinks, existingLinks, syncNoteConnections } from "@/lib/refs";
import { NotFound, errorResponse, findScope, mutate, read, removeImages } from "@/lib/store";

type Ctx = RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/notes/[noteId]">;

/** Edit a note's text and links, or dismiss one of its suggested links. */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { courseId, topicId, scopeId, noteId } = await ctx.params;
    const body = (await req.json()) as { text?: string; links?: unknown; dismissSuggestion?: string };
    const editing = typeof body.text === "string";
    const text = (body.text ?? "").trim().slice(0, NOTE_MAX);
    const { course } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    const links = editing ? await existingLinks(cleanNoteLinks(body.links, text), course) : [];

    const note = await mutate(
      (db) => {
        const { course, topic, scope } = findScope(db, courseId, topicId, scopeId);
        const note = scope.notes?.find((n) => n.id === noteId);
        if (!note) throw new NotFound(`note ${noteId}`);
        if (body.dismissSuggestion) note.suggestions = note.suggestions?.filter((s) => linkKey(s) !== body.dismissSuggestion);
        if (editing) {
          if (!text && !note.images?.length && !note.quote) throw new Error("A note can't be empty - delete it instead.");
          const changed = text !== note.text;
          note.text = text;
          if (links.length) note.links = links;
          else delete note.links;
          note.updatedAt = now();
          // New words may relate to other things: look for suggestions again.
          if (changed) delete note.suggestions;
          else note.suggestions = note.suggestions?.filter((s) => !links.some((l) => linkKey(l) === linkKey(s)));
          syncNoteConnections(db, course, topic, scope, note, note.id);
        }
        return note;
      },
      { courseId },
    );
    return Response.json({ note });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { courseId, topicId, scopeId, noteId } = await ctx.params;
    const images = await mutate(
      (db) => {
        const { course, topic, scope } = findScope(db, courseId, topicId, scopeId);
        const gone = scope.notes?.find((n) => n.id === noteId);
        scope.notes = scope.notes?.filter((n) => n.id !== noteId);
        syncNoteConnections(db, course, topic, scope, null, noteId);
        return gone?.images ?? [];
      },
      { courseId },
    );
    await removeImages(images);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
