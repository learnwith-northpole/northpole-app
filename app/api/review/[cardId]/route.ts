import { gradeAnswer } from "@/lib/ai";
import { now } from "@/lib/ids";
import { schedule } from "@/lib/sm2";
import { errorResponse, mutate, read } from "@/lib/store";

/** Grade a free-text answer (spec §5.6). Nothing is scheduled until the learner commits. */
export async function POST(req: Request, ctx: RouteContext<"/api/review/[cardId]">) {
  try {
    const { cardId } = await ctx.params;
    const { answer = "" } = (await req.json()) as { answer?: string };
    const card = (await read({ cardId })).cards[0];
    if (!card) return Response.json({ error: "Card not found" }, { status: 404 });
    const grade = await gradeAnswer(card.question, card.answerGuide, answer);
    return Response.json({ ...grade, answerGuide: card.answerGuide });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Commit a grade: the learner accepts or overrides the model's score, then SM-2
 * schedules the card. Overrides are logged as a calibration signal (spec §5.6).
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/review/[cardId]">) {
  try {
    const { cardId } = await ctx.params;
    const body = (await req.json()) as { answer: string; score: number; modelScore: number; right: string; missing: string };
    const card = await mutate((db) => {
      const card = db.cards.find((c) => c.id === cardId);
      if (!card) throw new Error("Card not found");
      const score = Math.max(0, Math.min(5, Math.round(body.score)));
      card.history.push({
        at: now(),
        answer: body.answer ?? "",
        score,
        modelScore: body.modelScore,
        overridden: score !== body.modelScore,
        right: body.right ?? "",
        missing: body.missing ?? "",
      });
      Object.assign(card, schedule(card, score));
      return card;
    }, { cardId });
    return Response.json({ due: card.due, interval: card.interval });
  } catch (e) {
    return errorResponse(e);
  }
}
