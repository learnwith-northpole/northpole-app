import { planImage } from "@/lib/ai";
import { newId, now } from "@/lib/ids";
import { dailyImageLimit, generateImage, ImageGenError, imageGenConfigured } from "@/lib/imagegen";
import { findCommonsFigure } from "@/lib/references";
import { errorResponse, findScope, imagesGeneratedToday, mutate, read, saveGeneratedImage } from "@/lib/store";

// Image generation queues on Cloudflare's free tier (20-50 s is typical), so let
// this route run past platform defaults (e.g. Vercel). Must stay above TIMEOUT_MS
// in lib/imagegen.ts plus planning and storage time.
export const maxDuration = 120;

/**
 * @polaroid: generates an AI illustration inside a thread (new or existing).
 * The request is combined with the course, topic, scope and recent thread
 * messages into an image prompt, so the picture fits what's being learned.
 * Limited per account per day (NORTHPOLE_IMAGE_DAILY_LIMIT, default 5).
 */
export async function POST(req: Request, ctx: RouteContext<"/api/courses/[courseId]/topics/[topicId]/scopes/[scopeId]/polaroid">) {
  try {
    const { courseId, topicId, scopeId } = await ctx.params;
    const body = (await req.json()) as { threadId?: string; request?: string };
    const request = (body.request ?? "").trim().slice(0, 600);

    if (!imageGenConfigured()) return Response.json({ error: "Image generation isn't set up on this NorthPole yet." }, { status: 503 });
    const limit = dailyImageLimit();
    const used = await imagesGeneratedToday();
    if (used >= limit) {
      return Response.json({ error: `You've used all ${limit} polaroids for today. They refresh at 00:00 UTC.`, remaining: 0 }, { status: 429 });
    }

    const { course, topic, scope } = findScope(await read({ courseId }), courseId, topicId, scopeId);
    const existing = body.threadId ? scope.threads.find((t) => t.id === body.threadId) : undefined;
    if (body.threadId && !existing) return Response.json({ error: "Thread not found." }, { status: 404 });
    const recent = (existing?.messages ?? []).slice(-6).map((m) => `${m.role === "user" ? "Learner" : "NorthPole"}: ${m.text.slice(0, 300)}`);

    // Stage timings, so slow generations can be traced to planning, the model or storage.
    const t0 = Date.now();
    const mark = (label: string, since: number) => `${label} ${((Date.now() - since) / 1000).toFixed(1)}s`;

    const plan = await planImage(course, topic, scope, recent, request);
    const planned = Date.now();
    if (plan.refuse || !plan.prompt) {
      return Response.json({ error: plan.reason || "NorthPole can't make that image. Try describing it differently." }, { status: 400 });
    }

    // Real things get an accurate reference figure too (free, doesn't count toward the limit).
    const [image, figure] = await Promise.all([
      generateImage(plan.prompt),
      plan.kind === "depiction" ? findCommonsFigure(plan.commonsQuery || request) : Promise.resolve(null),
    ]);
    const generated = Date.now();
    const path = await saveGeneratedImage(image.bytes, image.mime, courseId, plan.prompt);
    console.log(
      `[northpole] polaroid (${plan.kind}): ${mark("plan", t0)} · ${mark("generate", planned)} · ${mark("store", generated)} · total ${mark("", t0).trim()}` +
        (figure ? ` · commons: ${figure.title}` : ""),
    );

    const threadId = existing?.id ?? newId("th");
    await mutate(
      (db) => {
        const { scope } = findScope(db, courseId, topicId, scopeId);
        let thread = scope.threads.find((t) => t.id === threadId);
        if (!thread) {
          thread = { id: threadId, createdAt: now(), messages: [] };
          scope.threads.push(thread);
        }
        thread.messages.push(
          { role: "user", text: `@polaroid ${request}`.trim(), at: now() },
          {
            role: "model",
            text: plan.caption || `An illustration of ${scope.title}.`,
            at: now(),
            images: [path],
            generated: true,
            ...(figure ? { figure } : {}),
          },
        );
      },
      { courseId },
    );
    return Response.json({ threadId, remaining: Math.max(0, limit - used - 1), limit });
  } catch (e) {
    if (e instanceof ImageGenError) return Response.json({ error: e.message }, { status: 502 });
    return errorResponse(e);
  }
}
