import { suggestMapLinks } from "@/lib/ai";
import { connectionEnds, nodeKey } from "@/lib/graph";
import { newId, now } from "@/lib/ids";
import { NotFound, errorResponse, mutate, read } from "@/lib/store";
import type { Connection } from "@/lib/types";

const MAX_TOPICS = 150;
const pair = (a: string, b: string) => [a, b].sort().join("~");

/** AI pass over the whole map: new suggested links between topics, saved for the learner to keep or dismiss. */
export async function POST() {
  try {
    const db = await read();
    const topics = db.courses
      .filter((c) => c.status === "active")
      .flatMap((c) => c.topics.map((t, i) => ({ c, t, i, key: nodeKey(c.id, t.id) })))
      .slice(0, MAX_TOPICS);
    if (topics.length < 2) return Response.json({ added: 0 });

    // Anything already joined (including dismissed suggestions) isn't suggested again.
    const topicOf = (key: string) => key.replace(/^s:([^/]+\/[^/]+)\/.*$/, "t:$1");
    const joined = new Set(db.connections.map((x) => connectionEnds(x).map(topicOf)).map(([a, b]) => pair(a, b)));
    const lines = topics.map(({ c, t }, n) => `[${n}] ${c.title} › ${t.title}: ${t.summary.slice(0, 120)}`);
    const pairs = await suggestMapLinks(lines);

    const fresh: Connection[] = [];
    for (const { a, b, reason } of pairs) {
      const [x, y] = [topics[a], topics[b]];
      const neighbours = x.c.id === y.c.id && Math.abs(x.i - y.i) <= 1;
      if (neighbours || joined.has(pair(x.key, y.key))) continue;
      joined.add(pair(x.key, y.key));
      fresh.push({
        id: newId("x"),
        courseId: x.c.id,
        fromTopicId: x.t.id,
        fromScopeId: "",
        threadId: "",
        toTopicId: y.t.id,
        ...(y.c.id !== x.c.id ? { toCourseId: y.c.id } : {}),
        via: "suggested",
        reason,
        fromTitle: `${x.c.title} › ${x.t.title}`,
        question: reason,
        createdAt: now(),
      });
    }
    if (fresh.length) await mutate((db) => void db.connections.push(...fresh));
    return Response.json({ added: fresh.length });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Keep (it becomes a real link) or dismiss (never suggested again) one suggestion. */
export async function PATCH(req: Request) {
  try {
    const { id, courseId, action } = (await req.json()) as { id?: string; courseId?: string; action?: "keep" | "dismiss" | "remove" };
    if (!id || !courseId || !action) return Response.json({ error: "Missing id, course or action." }, { status: 400 });
    await mutate(
      (db) => {
        const x = db.connections.find((c) => c.id === id && (c.via === "suggested" || c.via === "linked"));
        if (!x) throw new NotFound(`link ${id}`);
        if (action === "keep") x.via = "linked";
        else {
          // Removing a kept link also stops it being suggested again.
          x.via = "suggested";
          x.dismissed = true;
        }
      },
      { courseId },
    );
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
