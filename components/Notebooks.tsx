"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { track } from "@/lib/analytics";
import { api, type CoursesResponse } from "@/lib/client";
import { notebookHref, plainNote } from "@/lib/noteLinks";
import { resumePoint } from "@/lib/progress";
import type { Course, Note, Scope, Topic } from "@/lib/types";
import { AppShell } from "./AppShell";
import { ErrorNote, Label, Spinner } from "./ui";

// All notebooks in one place: a card per course (how much is in it, the
// latest note), and a search across every note, so learners can go straight
// to the notes they want without opening a course first.

interface Entry {
  note: Note;
  course: Course;
  topic: Topic;
  scope: Scope;
  /** The note as plain text (link tokens as #label), for previews and search. */
  plain: string;
  at: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const snippet = (e: Entry) => e.plain.replace(/\s+/g, " ").trim() || e.note.quote?.text || (e.note.images?.length ? "An image note" : "");

/** In search results, show the part that matched: the note itself, else the passage it quotes. */
const matchedText = (e: Entry, q: string) => {
  const quote = e.note.quote?.text ?? "";
  return !e.plain.toLowerCase().includes(q) && quote.toLowerCase().includes(q) ? `“${quote}”` : snippet(e);
};

function entries(course: Course): Entry[] {
  return course.topics.flatMap((topic) =>
    (topic.scopes ?? []).flatMap((scope) =>
      (scope.notes ?? []).map((note) => ({ note, course, topic, scope, plain: plainNote(note.text), at: note.updatedAt ?? note.createdAt })),
    ),
  );
}

/** The matched words, marked. */
function Highlight({ text, query }: { text: string; query: string }) {
  const i = text.toLowerCase().indexOf(query);
  if (!query || i < 0) return <>{text}</>;
  const start = Math.max(0, i - 60);
  return (
    <>
      {start > 0 && "…"}
      {text.slice(start, i)}
      <mark className="rounded-[3px] bg-accent-light px-0.5 text-ink">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length, i + query.length + 160)}
      {i + query.length + 160 < text.length && "…"}
    </>
  );
}

export function Notebooks() {
  const [data, setData] = useState<CoursesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    api<CoursesResponse>("/api/courses").then(setData, (e: Error) => setError(e.message));
  }, []);

  const books = useMemo(() => {
    const active = (data?.courses ?? []).filter((c) => c.status === "active");
    return active
      .map((course) => {
        const all = entries(course).sort((a, b) => b.at.localeCompare(a.at));
        return { course, all, latest: all[0], topics: new Set(all.map((e) => e.topic.id)).size };
      })
      .sort((a, b) => (b.latest?.at ?? "").localeCompare(a.latest?.at ?? ""));
  }, [data]);

  const withNotes = books.filter((b) => b.all.length);
  const empty = books.filter((b) => !b.all.length);
  const total = withNotes.reduce((n, b) => n + b.all.length, 0);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return [];
    return books
      .flatMap((b) => b.all)
      .filter((e) => [e.plain, e.note.quote?.text ?? "", e.scope.title, e.topic.title, e.course.title].some((t) => t.toLowerCase().includes(q)))
      .slice(0, 40);
  }, [books, q]);

  return (
    <AppShell dueCount={data?.dueCount}>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-5 py-10 md:px-10">
          <Label>Notebooks</Label>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight">Your notes, by course</h1>
            {total > 0 && (
              <span className="text-[13px] text-muted">
                {total} note{total === 1 ? "" : "s"} in {withNotes.length} notebook{withNotes.length === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {error && (
            <div className="mt-6">
              <ErrorNote message={error} />
            </div>
          )}
          {!data && !error && (
            <div className="mt-10 text-muted">
              <Spinner />
            </div>
          )}

          {data && total > 0 && (
            <div className="relative mt-6">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => q && track("notebooks_searched", { results: matches.length })}
                placeholder="Search all your notes…"
                aria-label="Search all your notes"
                className="ph-no-capture h-11 w-full rounded-[8px] border border-line bg-surface pl-9 pr-3 text-[15px] outline-none placeholder:text-[#a3a19b] focus:border-accent"
              />
            </div>
          )}

          {q ? (
            <section className="mt-6" aria-label="Matching notes">
              <div className="text-[13px] text-muted">
                {matches.length ? `${matches.length}${matches.length === 40 ? "+" : ""} matching note${matches.length === 1 ? "" : "s"}` : "No notes match."}
              </div>
              <ul className="ph-no-capture mt-3 flex flex-col gap-2">
                {matches.map((e) => (
                  <li key={e.note.id}>
                    <Link
                      href={notebookHref({ courseId: e.course.id, topicId: e.topic.id, scopeId: e.scope.id }, e.note.id)}
                      className="block rounded-[8px] border border-line bg-surface px-4 py-3 transition-colors hover:border-accent/40"
                    >
                      <div className="truncate text-[11.5px] text-muted">
                        <span className="font-medium text-ink">{e.course.title}</span> › {e.topic.title} › {e.scope.title}
                      </div>
                      <p className="mt-1 line-clamp-3 text-[14px] leading-relaxed text-ink/85">
                        <Highlight text={matchedText(e, q)} query={q} />
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <>
              {data && books.length === 0 && (
                <div className="mt-8 rounded-[10px] border border-line bg-surface px-6 py-8 text-center">
                  <div className="font-serif text-[20px] font-semibold">No notebooks yet</div>
                  <p className="mt-1 text-[14px] text-muted">Each course you start gets a notebook. Notes you take while learning collect there.</p>
                  <Link href="/" className="mt-4 inline-block text-[13.5px] font-medium text-accent hover:underline underline-offset-2">
                    Start a course →
                  </Link>
                </div>
              )}

              {withNotes.length > 0 && (
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {withNotes.map((b) => (
                    <NotebookCard key={b.course.id} course={b.course} count={b.all.length} topics={b.topics} latest={b.latest} />
                  ))}
                </div>
              )}

              {empty.length > 0 && (
                <section className="mt-10" aria-label="Courses without notes">
                  <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">No notes yet</div>
                  <ul className="mt-2 divide-y divide-line rounded-[10px] border border-line bg-surface">
                    {empty.map(({ course }) => {
                      const resume = resumePoint(course);
                      return (
                        <li key={course.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <span className="min-w-0 truncate font-serif text-[16px] font-semibold">{course.title}</span>
                          <Link
                            href={`/course/${course.id}/${(resume?.topic ?? course.topics[0])?.id}`}
                            className="shrink-0 text-[12.5px] text-muted hover:text-accent"
                          >
                            Take notes while learning →
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

/** One course's notebook: how much is in it, and the most recent note. */
function NotebookCard({ course, count, topics, latest }: { course: Course; count: number; topics: number; latest: Entry }) {
  return (
    <Link
      href={`/course/${course.id}/notebook`}
      className="group flex flex-col rounded-[10px] border border-line bg-surface p-5 transition-all hover:-translate-y-px hover:border-accent/40 hover:shadow-[0_8px_24px_rgba(23,23,23,0.06)]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-[4px] bg-accent-light/60 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
          {count} note{count === 1 ? "" : "s"}
        </span>
        <span className="text-[12px] tabular-nums text-muted">
          in {topics} {topics === 1 ? "topic" : "topics"}
        </span>
      </div>
      <h3 className="mt-3 font-serif text-[22px] font-semibold leading-snug">{course.title}</h3>

      <div className="ph-no-capture mt-4 border-l-2 border-line pl-3">
        <div className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Latest · {latest.scope.title}</div>
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-ink/80">{snippet(latest)}</p>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-5 text-[12.5px]">
        <span className="text-muted">Edited {day(latest.at)}</span>
        <span className="font-medium text-accent group-hover:underline underline-offset-2">Open notebook →</span>
      </div>
    </Link>
  );
}
