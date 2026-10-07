import { generatePracticeCards, gradeAnswer } from "@/lib/ai";
import { newId, now } from "@/lib/ids";
import { initialCard, schedule } from "@/lib/sm2";
import { errorResponse, findCourse, mutate, read } from "@/lib/store";

// Weak answers earn practice cards aimed at what was missed: two for a score
// of 1-2, one for a 3. Capped per concept so a hard topic can't flood the queue.
const PRACTICE_FOR_SCORE: Record<number, number> = { 1: 2, 2: 2, 3: 1 };
const MAX_OPEN_PRACTICE_PER_SCOPE = 3;

/**
 * Answer a recall card (spec §5.6). The model's 1-5 grade is final: the server
 * grades, schedules the card with SM-2 and adds any practice cards in one step,
 * so nothing the browser sends can change a score.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/review/[cardId]">) {
  try {
    const { cardId } = await ctx.params;
    const { answer = "" } = (await req.json()) as { answer?: string };

    const card = (await read({ cardId })).cards[0];
    if (!card) return Response.json({ error: "Card not found" }, { status: 404 });
    const grade = await gradeAnswer(card.question, card.answerGuide, answer);

    // Practice cards for weak answers, from the concept's compact state (§9.2).
    const db = await read({ courseId: card.courseId });
    const course = findCourse(db, card.courseId);
    const topic = course.topics.find((t) => t.id === card.topicId);
    const scope = topic?.scopes?.find((s) => s.id === card.scopeId);
    const open = db.cards.filter((c) => c.scopeId === card.scopeId && c.kind === "practice" && c.reps === 0).length;
    const wanted = Math.min(PRACTICE_FOR_SCORE[grade.score] ?? 0, Math.max(0, MAX_OPEN_PRACTICE_PER_SCOPE - open));
    const practice =
      wanted && scope
        ? await generatePracticeCards(
            { course: course.title, topic: topic!.title, concept: scope.title, brief: scope.brief, keyPoints: scope.state?.key_points_covered ?? [] },
            card,
            answer,
            grade.missing,
            wanted,
          ).catch((e) => {
            console.error("[northpole] practice cards failed", e);
            return [];
          })
        : [];

    const updated = await mutate(
      (db) => {
        const c = db.cards.find((x) => x.id === cardId);
        if (!c) throw new Error("Card not found");
        c.history.push({ at: now(), answer, score: grade.score, modelScore: grade.score, overridden: false, right: grade.right, missing: grade.missing });
        Object.assign(c, schedule(c, grade.score));
        for (const p of practice) {
          db.cards.push({
            id: newId("r"),
            courseId: c.courseId,
            topicId: c.topicId,
            scopeId: c.scopeId,
            question: p.question,
            answerGuide: p.answerGuide,
            kind: "practice",
            focus: p.focus,
            parentId: c.id,
            ...initialCard(1), // tomorrow, alongside the card itself
            createdAt: now(),
            history: [],
          });
        }
        return c;
      },
      { courseId: card.courseId },
    );

    return Response.json({
      ...grade,
      answerGuide: card.answerGuide,
      nextDue: updated.due,
      practiceAdded: practice.length,
      practiceFocus: practice.map((p) => p.focus).filter(Boolean),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
