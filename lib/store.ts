import "server-only";
import { createClient } from "./supabase/server";
import type { Connection, Course, DB, RecallCard, Scope, Topic } from "./types";

// Supabase-backed store (spec §9.10). Routes keep the same read/mutate shape
// as the original local JSON store: load the signed-in user's rows into a DB
// object, change it in memory, and write back only what changed.
//
// Every query runs as the user (their JWT), so row-level security limits it to
// their own rows. Course writes use optimistic concurrency: an update must match
// the version it read, and a conflicting mutate is re-run on fresh data.

export class NotFound extends Error {}
export class Unauthorized extends Error {}
class Conflict extends Error {}

/** Narrows what a read/mutate loads. Most routes only touch one course or one card. */
export interface Slice {
  courseId?: string;
  cardId?: string;
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function session(): Promise<Client> {
  const sb = await createClient();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) throw new Unauthorized("Sign in to continue.");
  return sb;
}

/** Throws Unauthorized unless a user is signed in. */
export async function requireUser(): Promise<void> {
  await session();
}

interface Loaded {
  db: DB;
  versions: Map<string, number>;
  before: { courses: Map<string, string>; cards: Map<string, string>; connections: Map<string, string> };
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data as T;
}

async function load(sb: Client, slice: Slice): Promise<Loaded> {
  type Row<T> = { id: string; data: T; version?: number };
  const none = Promise.resolve({ data: [], error: null });

  const courses = slice.cardId
    ? none
    : (slice.courseId
        ? sb.from("courses").select("id,data,version").eq("id", slice.courseId)
        : sb.from("courses").select("id,data,version").order("created_at")
      ).then((r) => r);
  const cards = (
    slice.cardId
      ? sb.from("recall_cards").select("id,data").eq("id", slice.cardId)
      : slice.courseId
        ? sb.from("recall_cards").select("id,data").eq("course_id", slice.courseId)
        : sb.from("recall_cards").select("id,data").order("due")
  ).then((r) => r);
  const connections = slice.cardId
    ? none
    : (slice.courseId
        ? // A course's own connections, plus # references into it from the learner's other courses.
          sb.from("connections").select("id,data").or(`course_id.eq.${slice.courseId},data->>toCourseId.eq.${slice.courseId}`)
        : sb.from("connections").select("id,data")
      ).then((r) => r);

  const [c, k, x] = await Promise.all([courses, cards, connections]);
  const courseRows = check(c) as Row<Course>[];
  const cardRows = check(k) as Row<RecallCard>[];
  const connRows = check(x) as Row<Connection>[];

  const db: DB = {
    courses: courseRows.map((r) => ({ ...r.data, id: r.id })),
    cards: cardRows.map((r) => ({ ...r.data, id: r.id })),
    connections: connRows.map((r) => ({ ...r.data, id: r.id })),
  };
  const snap = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, JSON.stringify(x)]));
  return {
    db,
    versions: new Map(courseRows.map((r) => [r.id, r.version ?? 1])),
    before: { courses: snap(db.courses), cards: snap(db.cards), connections: snap(db.connections) },
  };
}

function diff<T extends { id: string }>(before: Map<string, string>, after: T[]) {
  const changed: T[] = [];
  for (const item of after) if (before.get(item.id) !== JSON.stringify(item)) changed.push(item);
  const ids = new Set(after.map((a) => a.id));
  const removed = [...before.keys()].filter((id) => !ids.has(id));
  return { changed, removed };
}

async function save(sb: Client, loaded: Loaded) {
  const { db, versions, before } = loaded;
  const now = new Date().toISOString();

  // Courses first: cards and connections reference them.
  const courses = diff(before.courses, db.courses);
  for (const course of courses.changed) {
    const version = versions.get(course.id);
    if (version === undefined) {
      check(await sb.from("courses").insert({ id: course.id, data: course }));
    } else {
      const rows = check(
        await sb
          .from("courses")
          .update({ data: course, version: version + 1, updated_at: now })
          .eq("id", course.id)
          .eq("version", version)
          .select("id"),
      ) as unknown[];
      if (rows.length === 0) throw new Conflict(course.id);
    }
  }
  if (courses.removed.length) check(await sb.from("courses").delete().in("id", courses.removed));

  const cards = diff(before.cards, db.cards);
  if (cards.changed.length)
    check(await sb.from("recall_cards").upsert(cards.changed.map((c) => ({ id: c.id, course_id: c.courseId, due: c.due, data: c }))));
  if (cards.removed.length) check(await sb.from("recall_cards").delete().in("id", cards.removed));

  const conns = diff(before.connections, db.connections);
  if (conns.changed.length)
    check(await sb.from("connections").upsert(conns.changed.map((c) => ({ id: c.id, course_id: c.courseId, data: c }))));
  if (conns.removed.length) check(await sb.from("connections").delete().in("id", conns.removed));
}

export async function read(slice: Slice = {}): Promise<DB> {
  return (await load(await session(), slice)).db;
}

export async function mutate<T>(fn: (db: DB) => T | Promise<T>, slice: Slice = {}): Promise<T> {
  const sb = await session();
  for (let attempt = 0; ; attempt++) {
    const loaded = await load(sb, slice);
    const result = await fn(loaded.db);
    try {
      await save(sb, loaded);
      return result;
    } catch (e) {
      if (e instanceof Conflict && attempt < 4) continue;
      throw e;
    }
  }
}

/** Number of recall cards due now, across all of the user's courses. */
export async function countDue(): Promise<number> {
  const sb = await session();
  const res = await sb.from("recall_cards").select("id", { count: "exact", head: true }).lte("due", new Date().toISOString());
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.count ?? 0;
}

// ---------------------------------------------------------------- embeddings (spec §5.1)

export async function getEmbeddings(courseId: string): Promise<Map<string, number[]>> {
  const sb = await session();
  const rows = check(await sb.from("topic_embeddings").select("topic_id,embedding").eq("course_id", courseId)) as {
    topic_id: string;
    embedding: number[];
  }[];
  return new Map(rows.map((r) => [r.topic_id, r.embedding]));
}

export async function saveEmbeddings(courseId: string, entries: { topicId: string; embedding: number[] }[]) {
  if (!entries.length) return;
  const sb = await session();
  const now = new Date().toISOString();
  check(
    await sb
      .from("topic_embeddings")
      .upsert(entries.map((e) => ({ course_id: courseId, topic_id: e.topicId, embedding: e.embedding, updated_at: now }))),
  );
}

export async function deleteEmbeddings(courseId: string, topicIds: string[]) {
  if (!topicIds.length) return;
  const sb = await session();
  check(await sb.from("topic_embeddings").delete().eq("course_id", courseId).in("topic_id", topicIds));
}

// ---------------------------------------------------------------- thread images

export const IMAGE_BUCKET = "thread-images";

/** Downloads images as base64 for the vision model. RLS only allows the owner's files. */
export async function downloadImages(paths: string[]): Promise<{ mime: string; data: string }[]> {
  const sb = await session();
  return Promise.all(
    paths.map(async (path) => {
      const { data, error } = await sb.storage.from(IMAGE_BUCKET).download(path);
      if (error || !data) throw new Error(`Couldn't load an attached image: ${error?.message ?? "missing"}`);
      return { mime: data.type || "image/jpeg", data: Buffer.from(await data.arrayBuffer()).toString("base64") };
    }),
  );
}

/** Best-effort clean-up when threads or courses are deleted. */
export async function removeImages(paths: string[]) {
  if (!paths.length) return;
  const sb = await session();
  const { error } = await sb.storage.from(IMAGE_BUCKET).remove(paths);
  if (error) console.error("[northpole] image clean-up failed", error.message);
}

// ---------------------------------------------------------------- generated images (@polaroid)

const startOfUtcDay = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z").toISOString();

/** How many images this user has generated today (UTC), for the daily limit. */
export async function imagesGeneratedToday(): Promise<number> {
  const sb = await session();
  const res = await sb.from("generated_images").select("id", { count: "exact", head: true }).gte("created_at", startOfUtcDay());
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.count ?? 0;
}

/** Stores a generated image in the user's private folder and records it against today's limit. */
export async function saveGeneratedImage(bytes: Buffer, mime: string, courseId: string, prompt: string): Promise<string> {
  const sb = await session();
  const { data } = await sb.auth.getClaims();
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
  const path = `${data!.claims.sub}/gen-${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from(IMAGE_BUCKET).upload(path, bytes, { contentType: mime });
  if (up.error) throw new Error(`Couldn't store the image: ${up.error.message}`);
  check(await sb.from("generated_images").insert({ course_id: courseId, path, prompt }));
  return path;
}

export function imagesIn(threads: { messages: { images?: string[] }[] }[]) {
  return threads.flatMap((t) => t.messages.flatMap((m) => m.images ?? []));
}

/** Every uploaded image in these scopes: thread attachments, polaroids and note images. */
export function imagesInScopes(scopes: Scope[]) {
  return [...imagesIn(scopes.flatMap((s) => s.threads)), ...scopes.flatMap((s) => (s.notes ?? []).flatMap((n) => n.images ?? []))];
}

// ---------------------------------------------------------------- lookups

export function findCourse(db: DB, courseId: string): Course {
  const c = db.courses.find((c) => c.id === courseId);
  if (!c) throw new NotFound(`course ${courseId}`);
  return c;
}

export function findTopic(db: DB, courseId: string, topicId: string): { course: Course; topic: Topic } {
  const course = findCourse(db, courseId);
  const topic = course.topics.find((t) => t.id === topicId);
  if (!topic) throw new NotFound(`topic ${topicId}`);
  return { course, topic };
}

export function findScope(
  db: DB,
  courseId: string,
  topicId: string,
  scopeId: string,
): { course: Course; topic: Topic; scope: Scope } {
  const { course, topic } = findTopic(db, courseId, topicId);
  const scope = topic.scopes?.find((s) => s.id === scopeId);
  if (!scope) throw new NotFound(`scope ${scopeId}`);
  return { course, topic, scope };
}

/** Courses are stored without embeddings; kept for callers that pass courses to the browser. */
export function publicCourse(course: Course): Course {
  return course;
}

export function errorResponse(err: unknown) {
  if (err instanceof Unauthorized) return Response.json({ error: err.message }, { status: 401 });
  if (err instanceof NotFound) return Response.json({ error: `Not found: ${err.message}` }, { status: 404 });
  const message = err instanceof Error ? err.message : String(err);
  console.error("[northpole]", err);
  return Response.json({ error: message }, { status: 500 });
}
