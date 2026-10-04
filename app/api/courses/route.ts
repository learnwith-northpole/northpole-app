import { generateRoadmap } from "@/lib/ai";
import { newId, now } from "@/lib/ids";
import { nextAction } from "@/lib/progress";
import { dueCards, nextDueDate } from "@/lib/server";
import { errorResponse, mutate, read } from "@/lib/store";
import type { Aptitude, Course } from "@/lib/types";

export async function GET() {
  try {
    const db = await read();
    const due = dueCards(db);
    return Response.json({
      courses: db.courses,
      dueCount: due.length,
      nextDue: nextDueDate(db),
      next: nextAction(db.courses, due),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const APTITUDES: Aptitude[] = ["beginner", "intermediate", "advanced"];

/** Onboarding (spec §4.2): generate a roadmap and save it as an editable draft. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { subject?: string; goal?: string; aptitude?: Aptitude; note?: string };
    const subject = (body.subject ?? "").trim().slice(0, 200);
    const goal = (body.goal ?? "").trim().slice(0, 2000);
    if (!subject && !goal) return Response.json({ error: "Tell NorthPole what you want to learn." }, { status: 400 });
    const apt = APTITUDES.includes(body.aptitude as Aptitude) ? (body.aptitude as Aptitude) : "beginner";
    const aptitudeNote = apt === "beginner" ? "" : (body.note ?? "").trim();

    const draft = await generateRoadmap(subject, apt, aptitudeNote, goal);
    const title = draft.title || subject || "New course";
    const course: Course = {
      id: newId("c"),
      subject: subject || title,
      title,
      tagline: draft.tagline || "",
      aptitude: apt,
      aptitudeNote,
      ...(goal ? { goal } : {}),
      status: "draft",
      topics: draft.topics.map((t) => ({ id: newId("t"), title: t.title, summary: t.summary, scopes: null })),
      createdAt: now(),
      lastVisited: null,
    };
    await mutate((db) => void db.courses.push(course), { courseId: course.id });
    return Response.json({ course });
  } catch (e) {
    return errorResponse(e);
  }
}
