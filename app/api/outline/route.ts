import { errorResponse, read } from "@/lib/store";

/** Titles only - courses, topics and concepts - for the # reference picker. */
export async function GET() {
  try {
    const db = await read();
    const courses = db.courses
      .filter((c) => c.status === "active")
      .map((c) => ({
        id: c.id,
        title: c.title,
        topics: c.topics.map((t) => ({ id: t.id, title: t.title, scopes: (t.scopes ?? []).map((s) => ({ id: s.id, title: s.title })) })),
      }));
    return Response.json({ courses });
  } catch (e) {
    return errorResponse(e);
  }
}
