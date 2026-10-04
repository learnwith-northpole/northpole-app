import { promises as fs } from "fs";
import path from "path";
import { errorResponse, mutate, requireUser, saveEmbeddings } from "@/lib/store";
import type { DB, Topic } from "@/lib/types";

// One-time import of the pre-Supabase local store (.data/northpole.json) into
// the signed-in account. Only works where that file exists (your machine);
// after a successful import the file is renamed so it can't be imported twice.

const FILE = path.join(process.cwd(), ".data", "northpole.json");

type LocalTopic = Topic & { embedding?: number[] };

async function readLocal(): Promise<DB | null> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as DB;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    await requireUser();
    const local = await readLocal();
    return Response.json({ available: !!local?.courses.length, courses: local?.courses.map((c) => c.title) ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST() {
  try {
    const local = await readLocal();
    if (!local?.courses.length) return Response.json({ error: "No local progress found to import." }, { status: 404 });

    const embeddings: { courseId: string; topicId: string; embedding: number[] }[] = [];
    const imported = await mutate((db) => {
      const have = new Set(db.courses.map((c) => c.id));
      const added: string[] = [];
      for (const course of local.courses) {
        if (have.has(course.id)) continue;
        const topics = (course.topics as LocalTopic[]).map(({ embedding, ...t }) => {
          if (embedding) embeddings.push({ courseId: course.id, topicId: t.id, embedding });
          return t;
        });
        db.courses.push({ ...course, topics });
        added.push(course.id);
      }
      const ids = new Set(added);
      db.cards.push(...local.cards.filter((c) => ids.has(c.courseId)));
      db.connections.push(...local.connections.filter((c) => ids.has(c.courseId)));
      return added.length;
    });

    for (const courseId of new Set(embeddings.map((e) => e.courseId))) {
      await saveEmbeddings(
        courseId,
        embeddings.filter((e) => e.courseId === courseId),
      ).catch((e) => console.error("[northpole] embedding import failed; they will be recomputed", e));
    }

    const stamp = new Date().toISOString().slice(0, 10);
    await fs.rename(FILE, FILE.replace(/\.json$/, `.imported-${stamp}.json`));
    return Response.json({ imported });
  } catch (e) {
    return errorResponse(e);
  }
}
