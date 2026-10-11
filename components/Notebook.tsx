"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { track } from "@/lib/analytics";
import { api, scopePath } from "@/lib/client";
import { useLastPlace } from "@/lib/lastPlace";
import { resumePoint } from "@/lib/progress";
import { plainNote } from "@/lib/noteLinks";
import type { Connection, Course, Note, NoteLink, Quote, Scope, Topic } from "@/lib/types";
import { AppShell } from "./AppShell";
import { useConfirm } from "./ConfirmDialog";
import { NorthPoleMark } from "./landing/NorthPoleMark";
import { Markdown } from "./Markdown";
import { ThreadImages } from "./topic/Attachments";
import { Backlinks, NoteEditor } from "./topic/Notes";
import { QuoteBlock } from "./topic/Selection";
import { Button, ErrorNote, Label, Spinner } from "./ui";
import { useCourse } from "./useCourse";

// The course notebook: every note, in roadmap order (topic → concept → note),
// as one page to revise from - and to refine: notes can be edited (with #
// links) or deleted right here. Links in notes land here (?focus=topic.concept),
// and each level shows what links to it. Exports as Markdown, or prints to
// PDF - the printout carries a quiet NorthPole header and footer.

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const num = (i: number) => String(i + 1).padStart(2, "0");

/** Note links into this course, by where they point: "" (whole course), topic id, or "topic.concept". */
function backlinksByTarget(course: Course, connections: Connection[]) {
  const map = new Map<string, Connection[]>();
  for (const c of connections) {
    if (c.via !== "note" || (c.toCourseId ?? c.courseId) !== course.id) continue;
    const key = c.toTopicId ? (c.toScopeId ? `${c.toTopicId}.${c.toScopeId}` : c.toTopicId) : "";
    map.set(key, [...(map.get(key) ?? []), c]);
  }
  return map;
}

/**
 * Topics and concepts to show, in roadmap order: those with notes, those
 * something links to, and the one a link just opened (even if still empty).
 */
function notebook(course: Course, linked = new Map<string, Connection[]>(), focus?: string) {
  return course.topics
    .map((topic, i) => ({
      topic,
      index: i,
      linked: linked.get(topic.id) ?? [],
      scopes: (topic.scopes ?? [])
        .map((scope) => ({ scope, notes: scope.notes ?? [], linked: linked.get(`${topic.id}.${scope.id}`) ?? [] }))
        .filter((x) => x.notes.length || x.linked.length || focus === `${topic.id}.${x.scope.id}`),
    }))
    .filter((t) => t.scopes.length || t.linked.length || focus === t.topic.id);
}

const quoted = (q: Quote) => q.text.split("\n").map((l) => `> ${l}`).join("\n");

const linkedLine = (links: Connection[]) => (links.length ? [`_Linked from: ${links.map((c) => c.fromTitle ?? c.question).join("; ")}_`, ""] : []);

function toMarkdown(course: Course, linked: Map<string, Connection[]>) {
  const lines = [`# ${course.title} - Notebook`, "", `_Exported from [NorthPole](${window.location.origin}) on ${day(new Date().toISOString())}._`, ""];
  lines.push(...linkedLine(linked.get("") ?? []));
  for (const { topic, index, scopes, linked: topicLinks } of notebook(course, linked)) {
    lines.push(`## ${num(index)} · ${topic.title}`, "", ...linkedLine(topicLinks));
    for (const { scope, notes, linked: scopeLinks } of scopes) {
      lines.push(`### ${scope.title}`, "", ...linkedLine(scopeLinks));
      for (const n of notes) {
        if (n.quote) lines.push(quoted(n.quote), "");
        if (n.images?.length) lines.push(`_(${n.images.length} image${n.images.length > 1 ? "s" : ""} - view in NorthPole)_`, "");
        if (n.text) lines.push(plainNote(n.text), "");
        lines.push(`<sub>${day(n.createdAt)}</sub>`, "", "---", "");
      }
    }
  }
  return lines.join("\n");
}

function download(course: Course, linked: Map<string, Connection[]>) {
  const blob = new Blob([toMarkdown(course, linked)], { type: "text/markdown;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const name = course.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
  Object.assign(document.createElement("a"), { href, download: `${name}-notebook.md` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  track("notebook_exported", { format: "markdown" });
}

/** Prints once every image has loaded, so none print as empty boxes. */
async function printNotebook() {
  track("notebook_exported", { format: "print" });
  const pending = [...document.querySelectorAll<HTMLImageElement>("[data-notebook] img")].filter((img) => !img.complete);
  await Promise.race([
    Promise.all(
      pending.map(
        (img) =>
          new Promise((done) => {
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          }),
      ),
    ),
    new Promise((done) => setTimeout(done, 8000)),
  ]);
  window.print();
}

/** CSS string literal (for generated content). */
const cssString = (s: string) => `"${s.replace(/["\\\n]/g, " ")}"`;

function pageFooter(host: string, title: string) {
  const box = 'font-family: var(--font-sans), system-ui, sans-serif; font-size: 7.5pt; color: #9a9892; vertical-align: top; padding-top: 4mm;';
  return `@page {
  @bottom-left { content: ${cssString(`NorthPole${host ? ` · ${host}` : ""}`)}; ${box} }
  @bottom-center { content: ${cssString(title)}; ${box} }
  @bottom-right { content: counter(page) " / " counter(pages); ${box} }
}`;
}

const noop = () => () => {};
/** This site's address, for the printed footer. */
const useHost = () => useSyncExternalStore(noop, () => window.location.host, () => "");

/** "← Back to …": where the learner opened the notebook from, else where they'd resume the course. */
function BackLink({ course }: { course?: Course }) {
  const place = useLastPlace();
  const resume = course ? resumePoint(course) : null;
  const href = place?.href ?? (course && resume ? `/course/${course.id}/${resume.topic.id}` : "/");
  const label = place?.label ?? resume?.topic.title ?? "Dashboard";
  return (
    <Link
      href={href}
      className="-ml-2 inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[13.5px] text-muted hover:bg-[#efede7] hover:text-ink print:hidden"
    >
      <span aria-hidden>←</span> Back to {label}
    </Link>
  );
}

export function Notebook({ courseId, focus, noteId }: { courseId: string; focus?: string; noteId?: string }) {
  const { data, error, reload } = useCourse(courseId);
  const [confirm, confirmDialog] = useConfirm();
  const course = data?.course;
  const linked = course ? backlinksByTarget(course, data?.connections ?? []) : new Map<string, Connection[]>();
  const sections = course ? notebook(course, linked, focus) : [];
  const count = sections.reduce((n, t) => n + t.scopes.reduce((m, s) => m + s.notes.length, 0), 0);
  const host = useHost();

  // A link opened this notebook at a topic, a concept or one note: scroll there (it flashes via .np-flash).
  const loaded = !!course;
  useEffect(() => {
    if (!loaded) return;
    const id = noteId ? `nb-n-${noteId}` : focus ? `nb-${focus.replace(".", "-")}` : null;
    if (!id) return;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [loaded, focus, noteId]);
  const flash = (id: string) => (id === (noteId ? `nb-n-${noteId}` : focus ? `nb-${focus.replace(".", "-")}` : "") ? "np-flash" : "");

  // The page title is the file name the print dialog suggests for the PDF, so
  // name it while printing (from the button or ⌘P), then put it back.
  const title = course?.title;
  useEffect(() => {
    if (!title) return;
    let before = document.title;
    const name = () => {
      before = document.title;
      document.title = `${title} - Notebook · NorthPole`;
    };
    const restore = () => {
      document.title = before;
    };
    window.addEventListener("beforeprint", name);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", name);
      window.removeEventListener("afterprint", restore);
    };
  }, [title]);

  return (
    <AppShell course={course} dueCount={data?.dueCount}>
      <div className="flex-1 overflow-y-auto print:overflow-visible" data-notebook>
        {error && (
          <div className="p-10">
            <ErrorNote message={error} />
          </div>
        )}
        {!course && !error && (
          <div className="p-10 text-muted">
            <Spinner />
          </div>
        )}
        {course && (
          <div className="mx-auto max-w-[72ch] px-5 pb-10 pt-4 md:px-10 print:max-w-none print:px-0 print:py-0">
            <BackLink course={course} />
            {/* Printed only: a quiet header on the first page... */}
            <div className="mb-8 hidden items-center justify-between border-b border-line pb-3 text-[9pt] text-muted print:flex">
              <span className="flex items-center gap-1.5 font-serif text-[11pt] font-semibold text-accent">
                <NorthPoleMark className="h-[13px] w-[13px]" />
                NorthPole
              </span>
              <span>Notebook · exported {day(new Date().toISOString())}</span>
            </div>
            <Label className="mt-6 print:hidden">Notebook</Label>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight">{course.title}</h1>
              {count > 0 && (
                <div className="flex gap-2 print:hidden">
                  <Button size="sm" onClick={() => download(course, linked)}>
                    Download Markdown
                  </Button>
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={printNotebook}
                    title="Print, or choose “Save as PDF” in the print dialog"
                  >
                    Print / PDF
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-1 text-[14px] text-muted print:hidden">
              {count ? `${count} note${count === 1 ? "" : "s"} in roadmap order.` : "Notes you take while learning collect here, in roadmap order."}
            </p>
            <Backlinks links={linked.get("") ?? []} courseId={course.id} className="mt-5 print:hidden" />

            {count === 0 && !sections.length && (
              <div className="mt-8 rounded-[8px] border border-line bg-surface px-5 py-5 text-[14px] leading-relaxed text-muted">
                No notes yet. In any concept, switch the side panel to <span className="text-ink">Note</span> (or type{" "}
                <kbd className="rounded-[4px] border border-line px-1 text-[12px] text-ink">{"//"}</kbd>), or select text in the lesson and choose{" "}
                <span className="text-ink">Note</span>.
              </div>
            )}

            <div className="ph-no-capture">
              {sections.map(({ topic, index, scopes, linked: topicLinks }) => (
                <section key={topic.id} className="mt-10">
                  <h2
                    id={`nb-${topic.id}`}
                    className={`scroll-mt-6 break-after-avoid border-b border-line pb-2 font-serif text-[22px] font-semibold ${flash(`nb-${topic.id}`)}`}
                  >
                    <span className="mr-2 text-[13px] tabular-nums text-muted">{num(index)}</span>
                    {topic.title}
                  </h2>
                  <Backlinks links={topicLinks} courseId={course.id} className="mt-3 print:hidden" />
                  {scopes.length === 0 && <EmptyHere course={course} topic={topic} />}
                  {scopes.map(({ scope, notes, linked: scopeLinks }) => (
                    <div key={scope.id} id={`nb-${topic.id}-${scope.id}`} className={`mt-6 scroll-mt-6 rounded-[8px] ${flash(`nb-${topic.id}-${scope.id}`)}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="break-after-avoid text-[15px] font-semibold">{scope.title}</h3>
                        <Link
                          href={`/course/${course.id}/${topic.id}?scope=${scope.id}`}
                          className="shrink-0 text-[12px] text-muted hover:text-accent print:hidden"
                        >
                          Open concept →
                        </Link>
                      </div>
                      <Backlinks links={scopeLinks} courseId={course.id} className="mt-2 print:hidden" />
                      {notes.length === 0 && <EmptyHere course={course} topic={topic} scopeId={scope.id} />}
                      <div className="mt-2 flex flex-col gap-4">
                        {notes.map((n) => (
                          <NotebookEntry
                            key={n.id}
                            note={n}
                            course={course}
                            topic={topic}
                            scope={scope}
                            onChanged={reload}
                            confirm={confirm}
                            className={flash(`nb-n-${n.id}`)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              ))}
            </div>

            {/* ...and a footer in every page's bottom margin, with page numbers (Chrome and Edge print these). */}
            {count > 0 && <style>{pageFooter(host, course.title)}</style>}
          </div>
        )}
      </div>
      {confirmDialog}
    </AppShell>
  );
}

/** A linked-to topic or concept with no notes yet. */
function EmptyHere({ course, topic, scopeId }: { course: Course; topic: Topic; scopeId?: string }) {
  return (
    <p className="mt-2 text-[13px] text-muted print:hidden">
      No notes here yet.
      {/* Concepts already have "Open concept →" beside their title. */}
      {!scopeId && (
        <Link href={`/course/${course.id}/${topic.id}`} className="ml-1 text-accent hover:underline underline-offset-2">
          Open the lesson →
        </Link>
      )}
    </p>
  );
}

/** One note in the notebook. Edit refines it in place (with # links); the change shows everywhere. */
function NotebookEntry({
  note,
  course,
  topic,
  scope,
  onChanged,
  confirm,
  className = "",
}: {
  note: Note;
  course: Course;
  topic: Topic;
  scope: Scope;
  onChanged: () => Promise<unknown>;
  confirm: ReturnType<typeof useConfirm>[0];
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `${scopePath(course.id, topic.id, scope.id)}/notes/${note.id}`;

  async function save(text: string, links: NoteLink[]) {
    await api(path, { method: "PATCH", body: { text, links } });
    track("note_edited", { where: "notebook", links: links.length });
    await onChanged();
  }

  async function remove() {
    const ok = await confirm({
      title: "Delete this note?",
      body: "The note and any images in it will be removed. This can't be undone.",
      confirmLabel: "Delete note",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(path, { method: "DELETE" });
      track("note_deleted", { where: "notebook" });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <article
      id={`nb-n-${note.id}`}
      className={`scroll-mt-6 rounded-[8px] border bg-surface px-4 py-3 transition-colors print:rounded-none print:border-0 print:border-l print:px-3 ${
        editing ? "border-accent/50" : "border-line"
      } ${note.images?.length ? "" : "break-inside-avoid"} ${className}`}
    >
      {note.quote && <QuoteBlock quote={note.quote} />}
      {/* Images first, then the words about them. */}
      <ThreadImages paths={note.images} full />
      {editing ? (
        <NoteEditor
          note={note}
          here={{ courseId: course.id, topicId: topic.id, scopeId: scope.id }}
          onSave={save}
          onDone={() => setEditing(false)}
          className={note.images?.length || note.quote ? "mt-3" : ""}
        />
      ) : (
        note.text && (
          <div
            className={`ph-no-capture ${note.images?.length ? "mt-3" : ""}`}
            onDoubleClick={(e) => {
              // Double-click to refine (but not on a link, and not while selecting a word to copy).
              if ((e.target as Element).closest("a")) return;
              window.getSelection()?.removeAllRanges();
              setEditing(true);
            }}
            title="Double-click to edit"
          >
            <Markdown text={note.text} className="prose-sm-np" noteLinks={note.links} />
          </div>
        )
      )}
      {error && <div className="mt-1 text-[12px] text-error">{error}</div>}
      {!editing && (
        <div className="mt-2 flex items-center gap-3 text-[11.5px] text-muted">
          <span>
            {day(note.createdAt)}
            {note.updatedAt ? " · edited" : ""}
          </span>
          <button type="button" onClick={() => setEditing(true)} className="hover:text-ink cursor-pointer print:hidden">
            Edit
          </button>
          <button type="button" onClick={remove} className="hover:text-error cursor-pointer print:hidden">
            Delete
          </button>
        </div>
      )}
    </article>
  );
}
