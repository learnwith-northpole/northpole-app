"use client";

import Link from "next/link";
import { track } from "@/lib/analytics";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { api, scopePath, streamPost, type RoutingSuggestion, type ThreadPatchResponse } from "@/lib/client";
import { QUOTE_MAX } from "@/lib/quote";
import type { Connection, Course, Note, NoteLink, NoteSuggestion, Quote, Ref, Scope, Thread, Topic } from "@/lib/types";
import { Markdown } from "../Markdown";
import { useConfirm } from "../ConfirmDialog";
import { ErrorNote, Label } from "../ui";
import { uploadImage } from "@/lib/uploads";
import { AttachButton, AttachmentPreviews, DropZone, ThreadImages, useAttachments, useWindowFileDrag } from "./Attachments";
import { HashIcon, MentionMenu, RefChips, useMentions } from "./Mentions";
import { LocalGraph } from "../graph/LocalGraph";
import { linkKey, linkToken, plainNote } from "@/lib/noteLinks";
import { Backlinks, NoteItem } from "./Notes";
import { AskIcon, NoteIcon, QuoteBlock, type QuoteMode } from "./Selection";
import {
  CameraIcon,
  CommandMenu,
  POLAROID,
  PolaroidChip,
  PolaroidDeveloping,
  PolaroidPrint,
  RealFigure,
  parsePolaroid,
  useCommandInput,
  usePolaroidQuota,
  type Quota,
} from "./Polaroid";

type Outgoing = { files: File[]; previews: string[] };
const NONE: Outgoing = { files: [], previews: [] };

interface Pending {
  threadId: string | null;
  question: string;
  text: string;
  routing: RoutingSuggestion | null;
  /** Local previews of images being sent with the question. */
  previews: string[];
  /** A @polaroid image is being generated. */
  polaroid?: boolean;
  quote?: Quote;
  refs?: Ref[];
}

/** Lets the lesson talk to the panel: hand it a selected passage, or open what a highlight belongs to. */
export interface PanelHandle {
  attach: (quote: Quote, mode: QuoteMode, trimmed?: boolean) => void;
  reveal: (kind: "thread" | "note", id: string) => void;
}

/** "//" at the start of the box switches it to a note. */
const NOTE_PREFIX = /^\/\/\s?/;

function PolaroidButton({ onClick, disabled, small }: { onClick: () => void; disabled?: boolean; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="Generate an image (@polaroid)"
      title="Generate an image (@polaroid)"
      className={`flex shrink-0 items-center justify-center rounded-[6px] text-muted hover:bg-[#efede7] hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default ${
        small ? "h-8 w-8" : "h-7 w-7"
      }`}
    >
      <CameraIcon />
    </button>
  );
}

/**
 * The scope's side panel, in two tabs:
 *  - Threads (spec §5.4): each question opens a collapsible thread and its
 *    follow-ups stay inside it. User questions are quiet; answers are
 *    dominant; routing reads as a margin annotation (§13.5).
 *  - Notes: the learner's own writing, saved as-is with no AI reply.
 * One composer serves both; its Ask | Note switch is the same as the tabs.
 */
export function ThreadsPanel({
  course,
  topic,
  scope,
  connections,
  focusThreadId,
  onChanged,
  handle,
  onShowInLesson,
}: {
  course: Course;
  topic: Topic;
  scope: Scope;
  connections: Connection[];
  focusThreadId?: string;
  onChanged: () => Promise<unknown>;
  handle?: React.Ref<PanelHandle>;
  /** Scrolls the lesson to a quoted passage by its highlight key. */
  onShowInLesson?: (key: string) => void;
}) {
  const [flash, setFlash] = useState<string | null>(null);
  const [view, setView] = useState<"threads" | "notes" | "map">("threads");
  const noting = view === "notes";
  const mapping = view === "map";
  const [quote, setQuote] = useState<{ quote: Quote; trimmed?: boolean } | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const notes = scope.notes ?? [];
  const [open, setOpen] = useState<Set<string>>(() => new Set(focusThreadId ? [focusThreadId] : []));
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const composer = useAttachments();
  const [quota, setQuota] = usePolaroidQuota();
  const {
    ref: draftRef,
    showMenu,
    pick: pickPolaroid,
    onChange: onDraftChange,
    onKeyDown: onDraftCommandKey,
    polaroidMode,
  } = useCommandInput<HTMLTextAreaElement>(draft, setDraft);
  const polaroidBlocked = !!quota && (!quota.configured || quota.remaining === 0);
  // Commands are for questions; a note is saved exactly as typed.
  const polaroidOn = polaroidMode && !noting;
  const here = useMemo(() => ({ courseId: course.id, topicId: topic.id, scopeId: scope.id }), [course.id, topic.id, scope.id]);
  // "#" in a question references (chips); "#" in a note links (inline #[label]).
  const mentions = useMentions({ value: draft, setValue: setDraft, input: draftRef, here, enabled: view === "threads" });
  const noteLinks = useMentions({ value: draft, setValue: setDraft, input: draftRef, here, enabled: noting, mode: "links" });
  const draggingFiles = useWindowFileDrag();
  const listEnd = useRef<HTMLDivElement>(null);
  const notesEnd = useRef<HTMLDivElement>(null);
  const [confirm, confirmDialog] = useConfirm();
  const base = scopePath(course.id, topic.id, scope.id);

  useEffect(() => {
    if (focusThreadId) document.getElementById(`thread-${focusThreadId}`)?.scrollIntoView({ block: "center" });
  }, [focusThreadId]);

  function focusComposer() {
    requestAnimationFrame(() => {
      const el = draftRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }

  useImperativeHandle(handle, () => ({
    attach(q, mode, trimmed) {
      setQuote({ quote: q, trimmed });
      setView(mode === "note" ? "notes" : "threads");
      track(mode === "note" ? "selection_note" : "selection_ask", { source: q.source });
      focusComposer();
    },
    reveal(kind, id) {
      setView(kind === "note" ? "notes" : "threads");
      if (kind === "thread") setOpen(new Set([id]));
      setFlash(id);
      track("highlight_opened", { kind });
      requestAnimationFrame(() => document.getElementById(`${kind}-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
    },
  }));

  /** The # button: starts a reference at the end of the question. */
  function insertHash() {
    const v = draft + (draft && !/\s$/.test(draft) ? " #" : "#");
    setDraft(v);
    requestAnimationFrame(() => {
      const el = draftRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(v.length, v.length);
      mentions.track(el);
      noteLinks.track(el);
    });
  }

  function switchTo(next: "threads" | "notes" | "map") {
    setView(next);
    focusComposer();
  }

  function onComposerChange(v: string) {
    if (!noting && NOTE_PREFIX.test(v)) {
      setView("notes");
      track("note_mode", { via: "slash" });
      v = v.replace(NOTE_PREFIX, "");
    }
    onDraftChange(v);
  }

  async function saveNote() {
    const text = draft;
    const q = quote;
    const links = noteLinks.links;
    if ((!text.trim() && !composer.items.length && !q) || savingNote) return;
    const outgoing = composer.take();
    setSavingNote(true);
    setError(null);
    setDraft("");
    setQuote(null);
    try {
      const images = await Promise.all(outgoing.files.map(uploadImage));
      await api<{ note: Note }>(`${base}/notes`, { body: { text, images, quote: q?.quote, links } });
      noteLinks.setLinks([]);
      track("note_saved", { images: images.length, quoted: q?.quote.source ?? "none", links: links.length, cross_course: links.some((l) => l.courseId !== course.id) });
      await onChanged();
      setTimeout(() => notesEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 0);
    } catch (e) {
      // Give the words back so nothing typed is lost.
      setDraft(text);
      setQuote(q);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingNote(false);
    }
  }

  async function editNote(id: string, text: string, links: NoteLink[]) {
    await api(`${base}/notes/${id}`, { method: "PATCH", body: { text, links } });
    track("note_edited", { links: links.length });
    await onChanged();
  }

  /** An AI-suggested link: keeping it adds "#[label]" to the end of the note. */
  async function onSuggestion(n: Note, sug: NoteSuggestion, keep: boolean) {
    const key = linkKey(sug);
    if (keep) {
      const { reason: _reason, ...link } = sug; // eslint-disable-line @typescript-eslint/no-unused-vars
      const text = `${n.text.trimEnd()}${n.text.trim() ? " " : ""}${linkToken(link.label)}`;
      await api(`${base}/notes/${n.id}`, { method: "PATCH", body: { text, links: [...(n.links ?? []), link], dismissSuggestion: key } });
    } else await api(`${base}/notes/${n.id}`, { method: "PATCH", body: { dismissSuggestion: key } });
    track(keep ? "note_link_suggestion_kept" : "note_link_suggestion_dismissed", { cross_course: sug.courseId !== course.id });
    await onChanged();
  }

  async function removeNote(id: string) {
    const ok = await confirm({
      title: "Delete this note?",
      body: "The note and any images in it will be removed. This can't be undone.",
      confirmLabel: "Delete note",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`${base}/notes/${id}`, { method: "DELETE" });
      track("note_deleted");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** "Ask about this" on a note: the note becomes the quoted passage of a new question. */
  function askAboutNote(n: Note) {
    const plain = plainNote(n.text);
    const q: Quote = plain
      ? { text: plain.slice(0, QUOTE_MAX), source: "note", ...(n.quote ? { context: n.quote.text } : {}) }
      : n.quote!;
    setQuote({ quote: q, trimmed: plain.length > QUOTE_MAX });
    switchTo("threads");
  }

  /** @polaroid: generate an image in a new or existing thread. */
  async function develop(request: string, threadId: string | null) {
    if (pending) return;
    setError(null);
    setPending({ threadId, question: `${POLAROID} ${request}`.trim(), text: "", routing: null, previews: [], polaroid: true });
    if (!threadId) {
      setOpen(new Set());
      setTimeout(() => listEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 0);
    }
    try {
      track("polaroid_requested", { follow_up: !!threadId });
      const r = await api<{ threadId: string; remaining: number; limit: number }>(`${base}/polaroid`, { body: { threadId, request } });
      track("polaroid_generated", { remaining: r.remaining });
      setQuota((q) => (q ? { ...q, remaining: r.remaining, limit: r.limit } : q));
      setOpen(new Set([r.threadId]));
      await onChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      track("polaroid_failed", { reason: /polaroids for today/.test(message) ? "daily_limit" : /busy|didn't finish/.test(message) ? "timeout" : "error" });
      if (/polaroids for today/.test(message)) setQuota((q) => (q ? { ...q, remaining: 0 } : q));
    } finally {
      setPending(null);
    }
  }

  async function ask(question: string, threadId: string | null, outgoing: Outgoing = NONE, quote?: Quote, refs?: Ref[]) {
    const request = parsePolaroid(question);
    if (request !== null) return develop(request, threadId);
    if ((!question.trim() && !outgoing.files.length && !quote) || pending) return;
    setError(null);
    setPending({ threadId, question, text: "", routing: null, previews: outgoing.previews, quote, refs });
    // A new question collapses earlier threads so the new one has the stage.
    if (!threadId) setOpen(new Set());
    if (!threadId) setTimeout(() => listEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 0);
    try {
      track("thread_question", {
        follow_up: !!threadId,
        images: outgoing.files.length,
        quoted: quote?.source ?? "none",
        refs: refs?.length ?? 0,
        cross_course: !!refs?.some((r) => r.courseId !== course.id),
      });
      const images = await Promise.all(outgoing.files.map(uploadImage));
      const res = await streamPost(`${base}/threads`, { threadId, question, images, quote, refs }, (text) =>
        setPending((p) => (p ? { ...p, text } : p)),
      );
      const id = res.headers.get("X-Thread-Id");
      if (id) setOpen(new Set([id]));
      if (res.error) setError(res.error);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(null);
    }
  }

  async function act(threadId: string, action: "connect" | "dismiss" | "disconnect", toTopicId?: string) {
    try {
      await api<ThreadPatchResponse>(`${base}/threads/${threadId}`, { method: "PATCH", body: { action, toTopicId } });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(threadId: string) {
    const ok = await confirm({
      title: "Delete this thread?",
      body: "The question, its answers and any connection made from it will be removed. This can't be undone.",
      confirmLabel: "Delete thread",
      danger: true,
    });
    if (!ok) return;
    await api(`${base}/threads/${threadId}`, { method: "DELETE" });
    await onChanged();
  }

  const pointsHere = (c: Connection) => (c.toCourseId ?? c.courseId) === course.id && c.toTopicId === topic.id;
  // Threads tab: questions elsewhere that connect here. Notes tab: notes that link here (this concept, or its whole topic).
  const incoming = connections.filter((c) => pointsHere(c) && (!c.via || c.via === "reference"));
  const linkedFrom = connections.filter((c) => pointsHere(c) && c.via === "note" && (!c.toScopeId || c.toScopeId === scope.id));
  // Accordion: opening a thread closes the others.
  const toggle = (id: string) => setOpen((o) => (o.has(id) ? new Set() : new Set([id])));

  const canSend = !!draft.trim() || composer.items.length > 0 || !!quote;
  const busy = noting ? savingNote : !!pending;
  const linking = mentions.menu ?? noteLinks.menu;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <DropZone
        active={draggingFiles && !busy && !mapping}
        full={composer.full}
        onFiles={composer.add}
        hint={noting ? "Add them to a note" : "Ask about them in a new thread"}
      />
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div role="tablist" aria-label="Threads, notes and map" className="flex items-center gap-4 border-b border-line">
          <PanelTab active={view === "threads"} count={scope.threads.length} onClick={() => switchTo("threads")}>
            Threads
          </PanelTab>
          <PanelTab active={noting} count={notes.length} onClick={() => switchTo("notes")}>
            Notes
          </PanelTab>
          <PanelTab active={mapping} count={0} onClick={() => setView("map")}>
            Map
          </PanelTab>
        </div>

        {mapping && <LocalGraph course={course} topic={topic} scope={scope} />}

        {view === "threads" && (
          <>
            {scope.threads.length === 0 && !pending && (
              <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
                Ask anything about <span className="text-ink">{scope.title}</span>. Each question becomes its own thread, so follow-ups never bury the
                main line. Select text in the lesson to ask about that exact passage.
              </p>
            )}

            <div className="ph-no-capture mt-1 flex flex-col">
              {scope.threads.map((t) => (
                <ThreadItem
                  key={t.id}
                  thread={t}
                  course={course}
                  topic={topic}
                  open={open.has(t.id)}
                  highlight={t.id === focusThreadId || t.id === flash}
                  onShowQuote={onShowInLesson ? (i) => onShowInLesson(`thread:${t.id}:${i}`) : undefined}
                  onToggle={() => toggle(t.id)}
                  pending={pending?.threadId === t.id ? pending : null}
                  quota={quota}
                  busy={!!pending}
                  onFollowUp={(q, att) => ask(q, t.id, att)}
                  onAct={(a, to) => act(t.id, a, to)}
                  onDelete={() => remove(t.id)}
                />
              ))}
              {pending && !pending.threadId && (
                <div className="border-t border-line py-3">
                  <Question text={pending.question} previews={pending.previews} quote={pending.quote} refs={pending.refs} courseId={course.id} />
                  {pending.polaroid ? <PolaroidDeveloping /> : <Answer text={pending.text} streaming />}
                </div>
              )}
              <div ref={listEnd} />
            </div>
          </>
        )}

        {noting && (
          <>
            {notes.length === 0 && (
              <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
                Your own notes on <span className="text-ink">{scope.title}</span> - saved as you write them, with no AI reply. Type{" "}
                <kbd className="rounded-[4px] border border-line bg-surface px-1 text-[12px] text-ink">{"//"}</kbd> in the box below, or select text in the
                lesson and choose <span className="text-ink">Note</span>. Type <kbd className="rounded-[4px] border border-line bg-surface px-1 text-[12px] text-ink">#</kbd>{" "}
                in a note to link another course, topic or concept.
              </p>
            )}
            <div className="ph-no-capture mt-1 flex flex-col">
              {notes.map((n) => (
                <NoteItem
                  key={n.id}
                  note={n}
                  here={here}
                  base={base}
                  highlight={n.id === flash}
                  onSave={(text, links) => editNote(n.id, text, links)}
                  onSuggestion={(sug, keep) => onSuggestion(n, sug, keep)}
                  onDelete={() => removeNote(n.id)}
                  onAsk={() => askAboutNote(n)}
                  onShow={onShowInLesson ? () => onShowInLesson(`note:${n.id}`) : undefined}
                />
              ))}
              <div ref={notesEnd} />
            </div>
            <Backlinks links={linkedFrom} courseId={course.id} className="mt-6" />
          </>
        )}

        {error && (
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        )}

        {view === "threads" && incoming.length > 0 && (
          <div className="mt-8">
            <Label>Connected from elsewhere</Label>
            <ul className="mt-2 flex flex-col gap-2">
              {incoming.map((c) => {
                const from = c.fromTitle ?? course.topics.find((t) => t.id === c.fromTopicId)?.title ?? "another topic";
                return (
                  <li key={c.id} className="border-l-2 border-accent-light pl-3">
                    <Link
                      href={`/course/${c.courseId}/${c.fromTopicId}?scope=${c.fromScopeId}&thread=${c.threadId}`}
                      className="block text-[13.5px] leading-snug text-ink hover:text-accent"
                    >
                      {c.question}
                    </Link>
                    <div className="mt-0.5 text-[12px] text-muted">
                      from {from}
                      {c.via === "reference" && <span title="Referenced with #"> · # referenced</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <form
        hidden={mapping}
        className={`border-t px-4 py-3 transition-colors ${noting ? "border-amber/40 bg-[#fdfbf6]" : "border-line bg-surface"}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSend) return;
          if (noting) return void saveNote();
          const q = draft;
          if (polaroidOn && polaroidBlocked) return;
          setDraft("");
          if (polaroidOn) return void ask(q, null, NONE);
          // Polaroids are generated from the description; attachments and quotes stay for the next question.
          const quoted = quote?.quote;
          const refs = mentions.refs;
          setQuote(null);
          mentions.setRefs([]);
          ask(q, null, composer.take(), quoted, refs.length ? refs : undefined);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          composer.add(e.dataTransfer.files);
        }}
      >
        {linking ? <MentionMenu menu={linking} /> : showMenu && !noting && <CommandMenu quota={quota} onPick={pickPolaroid} />}
        {!noting && <RefChips refs={mentions.refs} courseId={course.id} onRemove={mentions.remove} className="mb-2" />}
        {polaroidOn && <PolaroidChip quota={quota} />}
        {quote && <QuoteBlock quote={quote.quote} trimmed={quote.trimmed} onRemove={() => setQuote(null)} />}
        <AttachmentPreviews items={composer.items} onRemove={composer.remove} />
        {composer.error && <div className="mt-1 text-[12px] text-error">{composer.error}</div>}
        <textarea
          ref={draftRef}
          onPaste={composer.onPaste}
          value={draft}
          onChange={(e) => {
            onComposerChange(e.target.value);
            mentions.track(e.target);
            noteLinks.track(e.target);
          }}
          onSelect={(e) => {
            mentions.track(e.currentTarget);
            noteLinks.track(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (mentions.onKeyDown(e) || noteLinks.onKeyDown(e)) return;
            if (!noting && onDraftCommandKey(e)) return;
            // Backspace in an empty note box goes back to asking (the reverse of typing "//").
            if (noting && e.key === "Backspace" && !draft && !quote && !composer.items.length) {
              e.preventDefault();
              setView("threads");
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={noting ? 3 : 2}
          placeholder={
            noting
              ? quote
                ? "Add your thoughts on this passage, or just save it…"
                : "Write a note - just for you, no AI reply (# to link)"
              : quote
                ? "What do you want to know about this passage?"
                : `Ask about ${scope.title}… (# to reference, // for a note)`
          }
          aria-label={noting ? "Write a note" : "Ask a question"}
          className={`w-full resize-none bg-transparent text-[14.5px] leading-relaxed outline-none placeholder:text-[#a3a19b] ${composer.items.length ? "mt-2" : ""}`}
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <ModeSwitch noting={noting} onChange={(n) => switchTo(n ? "notes" : "threads")} />
            <AttachButton onFiles={composer.add} disabled={busy || composer.full} />
            <ReferenceButton onClick={insertHash} disabled={busy} noting={noting} />
            {!noting && <PolaroidButton onClick={pickPolaroid} disabled={!!pending} />}
          </div>
          <button
            type="submit"
            disabled={!canSend || busy || (polaroidOn && polaroidBlocked)}
            className="shrink-0 rounded-[6px] px-2 py-1 text-[13px] font-medium text-accent hover:bg-accent-light/50 disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            {noting ? (savingNote ? "Saving…" : "Save note →") : polaroidOn ? "Develop polaroid →" : "New thread →"}
          </button>
        </div>
      </form>
      {confirmDialog}
    </div>
  );
}

function ReferenceButton({ onClick, disabled, noting }: { onClick: () => void; disabled?: boolean; noting?: boolean }) {
  const label = noting ? "Link a course, topic or concept (#)" : "Reference a concept, topic or course (#)";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-muted hover:bg-[#efede7] hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default"
    >
      <HashIcon size={15} />
    </button>
  );
}

function PanelTab({ active, count, onClick, children }: { active: boolean; count: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px flex items-baseline gap-1.5 border-b-2 pb-2 text-[11px] font-medium uppercase tracking-[0.08em] cursor-pointer ${
        active ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
      {count > 0 && <span className="text-[11.5px] normal-case tracking-normal tabular-nums text-muted">{count}</span>}
    </button>
  );
}

/** Ask | Note: whether the box asks NorthPole or saves a note. */
function ModeSwitch({ noting, onChange }: { noting: boolean; onChange: (noting: boolean) => void }) {
  const item = (on: boolean) =>
    `flex h-7 items-center gap-1 rounded-[5px] px-2 text-[12px] font-medium cursor-pointer ${on ? "bg-surface text-ink shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-ink"}`;
  return (
    <div role="radiogroup" aria-label="Ask or note" className="mr-1 flex shrink-0 items-center gap-0.5 rounded-[6px] bg-[#efede7] p-0.5">
      <button type="button" role="radio" aria-checked={!noting} onClick={() => onChange(false)} className={item(!noting)} title="Ask NorthPole">
        <AskIcon size={13} />
        Ask
      </button>
      <button type="button" role="radio" aria-checked={noting} onClick={() => onChange(true)} className={item(noting)} title="Save a note (or type //)">
        <NoteIcon size={13} />
        Note
      </button>
    </div>
  );
}

/** The learner's question: quiet, tinted, clearly "yours" (spec §13.5). */
function Question({
  text,
  images,
  previews,
  quote,
  onShowQuote,
  refs,
  courseId,
}: {
  text: string;
  images?: string[];
  previews?: string[];
  quote?: Quote;
  onShowQuote?: () => void;
  refs?: Ref[];
  courseId?: string;
}) {
  return (
    <div className="rounded-[6px] bg-[#eeece5] px-3 py-2">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">You asked</div>
      {quote && (
        <div className="mt-1.5">
          <QuoteBlock quote={quote} onShow={onShowQuote} />
        </div>
      )}
      {text && <div className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-snug text-ink/80">{text}</div>}
      {refs && courseId && <RefChips refs={refs} courseId={courseId} className="mt-1.5" />}
      <ThreadImages paths={images} previews={previews?.length ? previews : undefined} />
    </div>
  );
}

/** NorthPole's answer: the dominant voice, anchored by a forest-green rule. */
function Answer({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className="mt-2.5 border-l-2 border-accent/70 pl-3">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-accent">NorthPole</div>
      <div className={`mt-1 ${streaming ? "caret" : ""}`} data-quote-source={streaming ? undefined : "answer"}>
        {text ? <Markdown text={text} className="prose-sm-np" streaming={streaming} /> : streaming ? <span className="text-[13px] text-muted">Thinking</span> : null}
      </div>
    </div>
  );
}

function ThreadItem({
  thread,
  course,
  topic,
  open,
  highlight,
  onToggle,
  pending,
  quota,
  busy,
  onFollowUp,
  onAct,
  onDelete,
  onShowQuote,
}: {
  thread: Thread;
  /** Scroll the lesson to the passage quoted by message i. */
  onShowQuote?: (messageIndex: number) => void;
  course: Course;
  topic: Topic;
  open: boolean;
  highlight: boolean;
  onToggle: () => void;
  pending: Pending | null;
  quota: Quota | null;
  busy: boolean;
  onFollowUp: (q: string, attachments: Outgoing) => void;
  onAct: (a: "connect" | "dismiss" | "disconnect", toTopicId?: string) => void;
  onDelete: () => void;
}) {
  const [follow, setFollow] = useState("");
  const followAtt = useAttachments();
  const {
    ref: followRef,
    showMenu: followMenu,
    pick: pickFollowPolaroid,
    onChange: onFollowChange,
    onKeyDown: onFollowCommandKey,
    polaroidMode: followPolaroid,
  } = useCommandInput<HTMLInputElement>(follow, setFollow);
  const [picking, setPicking] = useState(false);
  const first = thread.messages[0];
  const replies = Math.max(0, thread.messages.filter((m) => m.role === "user").length - 1);
  const imageCount = thread.messages.reduce((n, m) => n + (m.images?.length ?? 0), 0);
  const r = thread.routing;
  const others = course.topics.filter((t) => t.id !== topic.id);

  return (
    <div id={`thread-${thread.id}`} className={`border-t border-line py-3 ${highlight ? "bg-accent-light/25 -mx-2 px-2 rounded-[6px]" : ""}`}>
      <button onClick={onToggle} className="flex w-full items-start gap-2 text-left cursor-pointer" aria-expanded={open}>
        <span className={`mt-[3px] text-[10px] text-muted transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>
          ▶
        </span>
        <span className={`min-w-0 flex-1 text-[14px] leading-snug ${open ? "text-ink font-medium" : "text-ink"}`}>
          {first && parsePolaroid(first.text) !== null ? (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="relative top-[2px] text-accent">
                <CameraIcon size={14} />
              </span>
              {parsePolaroid(first.text) || "Illustrate this concept"}
            </span>
          ) : (
            <>
              {first?.quote && (
                <span className="mr-1 font-serif text-[15px] text-amber" title="About a selected passage" aria-label="About a selected passage">
                  “
                </span>
              )}
              {first?.text}
            </>
          )}
        </span>
        {!open && (replies > 0 || r?.status === "connected" || imageCount > 0) && (
          <span className="shrink-0 text-[11.5px] text-muted">
            {r?.status === "connected" ? "↔ " : ""}
            {imageCount > 0 ? `${imageCount} img ` : ""}
            {replies > 0 ? `+${replies}` : ""}
          </span>
        )}
      </button>
      {open && first?.quote && (
        <div className="mt-2 pl-[18px]">
          <QuoteBlock quote={first.quote} onShow={onShowQuote ? () => onShowQuote(0) : undefined} />
        </div>
      )}
      {open && first?.refs?.length ? <RefChips refs={first.refs} courseId={course.id} className="mt-2 pl-[18px]" /> : null}
      {open && first?.images?.length ? (
        <div className="pl-[18px]">
          <ThreadImages paths={first.images} />
        </div>
      ) : null}

      {open && (
        <div className="pl-[18px]">
          {thread.messages.map((m, i) =>
            i === 0 ? null : m.role === "user" ? (
              <div key={i} className="mt-5">
                <Question
                  text={m.text}
                  images={m.images}
                  quote={m.quote}
                  refs={m.refs}
                  courseId={course.id}
                  onShowQuote={onShowQuote ? () => onShowQuote(i) : undefined}
                />
              </div>
            ) : m.generated && m.images?.[0] ? (
              <div key={i}>
                <PolaroidPrint path={m.images[0]} caption={m.text} />
                {m.figure && <RealFigure figure={m.figure} />}
              </div>
            ) : (
              <Answer key={i} text={m.text} />
            ),
          )}
          {pending && (
            <>
              <div className="mt-5">
                <Question text={pending.question} previews={pending.previews} />
              </div>
              {pending.polaroid ? <PolaroidDeveloping /> : <Answer text={pending.text} streaming />}
            </>
          )}

          {/* Routing annotation (spec §5.1) */}
          {r?.status === "suggested" && (
            <div className="mt-3 border-l-2 border-amber pl-3 text-[12.5px] leading-snug">
              <span className="text-muted">↗ This connects to </span>
              <span className="font-medium text-ink">{r.topicTitle}</span>
              <span className="text-muted"> - </span>
              <button onClick={() => onAct("connect")} className="text-accent underline-offset-2 hover:underline cursor-pointer">
                save as a connection
              </button>
              <span className="text-muted"> · </span>
              <button onClick={() => onAct("dismiss")} className="text-muted hover:text-ink cursor-pointer">
                dismiss
              </button>
            </div>
          )}
          {r?.status === "connected" && (
            <div className="mt-3 border-l-2 border-accent pl-3 text-[12.5px] leading-snug">
              <span className="text-muted">↔ Connected to </span>
              <Link href={`/course/${course.id}/${r.topicId}`} className="font-medium text-accent hover:underline underline-offset-2">
                {r.topicTitle}
              </Link>
              <span className="text-muted"> · </span>
              <button onClick={() => onAct("disconnect")} className="text-muted hover:text-ink cursor-pointer">
                undo
              </button>
            </div>
          )}

          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!follow.trim() && !followAtt.items.length) return;
              const polaroid = parsePolaroid(follow) !== null;
              if (polaroid && quota && (!quota.configured || quota.remaining === 0)) return;
              onFollowUp(follow, polaroid ? NONE : followAtt.take());
              setFollow("");
            }}
          >
            {followMenu && <CommandMenu quota={quota} onPick={pickFollowPolaroid} />}
            {followPolaroid && <PolaroidChip quota={quota} />}
            <AttachmentPreviews items={followAtt.items} onRemove={followAtt.remove} />
            {followAtt.error && <div className="mt-1 text-[12px] text-error">{followAtt.error}</div>}
            <div className={`flex items-center gap-1 ${followAtt.items.length ? "mt-2" : ""}`}>
              <input
                ref={followRef}
                value={follow}
                onChange={(e) => onFollowChange(e.target.value)}
                onKeyDown={(e) => onFollowCommandKey(e)}
                onPaste={followAtt.onPaste}
                disabled={busy}
                placeholder="Follow up, or @polaroid for an image…"
                className="h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-accent disabled:opacity-60"
              />
              <AttachButton small onFiles={followAtt.add} disabled={busy || followAtt.full} />
              <PolaroidButton small onClick={pickFollowPolaroid} disabled={busy} />
            </div>
          </form>

          <div className="mt-2 flex items-center gap-3 text-[11.5px] text-muted">
            {r?.status !== "connected" &&
              others.length > 0 &&
              (picking ? (
                <select
                  autoFocus
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) onAct("connect", e.target.value);
                    setPicking(false);
                  }}
                  onBlur={() => setPicking(false)}
                  className="h-7 rounded-[6px] border border-line bg-surface px-1 text-[12px] text-ink"
                >
                  <option value="" disabled>
                    Connect to…
                  </option>
                  {others.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              ) : (
                <button onClick={() => setPicking(true)} className="hover:text-ink cursor-pointer">
                  Connect to a topic…
                </button>
              ))}
            <button onClick={onDelete} className="hover:text-error cursor-pointer">
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
