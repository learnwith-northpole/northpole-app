import { dueCards, nextDueDate } from "@/lib/server";
import { errorResponse, read } from "@/lib/store";

/** Due recall cards, oldest first (spec §6 "what's next" priority). */
export async function GET() {
  try {
    return await list();
  } catch (e) {
    return errorResponse(e);
  }
}

async function list() {
  const db = await read();
  const cards = dueCards(db).map((card) => {
    const course = db.courses.find((c) => c.id === card.courseId);
    const topic = course?.topics.find((t) => t.id === card.topicId);
    const scope = topic?.scopes?.find((s) => s.id === card.scopeId);
    return {
      id: card.id,
      question: card.question,
      kind: card.kind ?? "core",
      focus: card.focus ?? "",
      reps: card.reps,
      due: card.due,
      courseId: card.courseId,
      topicId: card.topicId,
      scopeId: card.scopeId,
      courseTitle: course?.title ?? "",
      topicTitle: topic?.title ?? "",
      scopeTitle: scope?.title ?? "",
    };
  });
  return Response.json({ cards, nextDue: nextDueDate(db) });
}
