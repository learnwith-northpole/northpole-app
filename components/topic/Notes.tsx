"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { linkKey, notebookHref, plainNote } from "@/lib/noteLinks";
import type { Connection, Note, NoteLink, NoteSuggestion } from "@/lib/types";
import { Markdown } from "../Markdown";
import { ThreadImages } from "./Attachments";
import { MentionMenu, useMentions } from "./Mentions";
import { QuoteBlock } from "./Selection";

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export interface Here {
  courseId: string;
  topicId: string;
  scopeId: string;
}

/**
 * One note: the passage it's about, its images, then the learner's words
 * (with #[links] to other parts of their learning). Notes are editable,
 * unlike threads - they're drafts, not a record.
 */
export function NoteItem({
  note,
  here,
  base,
  onSave,
  onDelete,
  onAsk,
  onShow,
  onSuggestion,
  highlight,
}: {
  note: Note;
  here: Here;
  /** API path of the note's scope. */
  base: string;
  onShow?: () => void;
  highlight?: boolean;
  onSave: (text: string, links: NoteLink[]) => Promise<void>;
  onDelete: () => void;
  onAsk: () => void;
  /** Keep (adds the link to the note) or dismiss an AI-suggested link. */
  onSuggestion: (s: NoteSuggestion, keep: boolean) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div
      id={`note-${note.id}`}
      className={`border-t border-line py-3 transition-colors duration-700 ${highlight ? "-mx-2 rounded-[6px] bg-accent-light/40 px-2" : ""}`}
    >
      {note.quote && <QuoteBlock quote={note.quote} onShow={onShow} />}
      <ThreadImages paths={note.images} />
      {editing ? (
        <NoteEditor note={note} here={here} onSave={onSave} onDone={() => setEditing(false)} />
      ) : (
        <>
          {note.text && (
            <div data-quote-source="note" className={note.images?.length ? "mt-2" : ""}>
              <Markdown text={note.text} className="prose-sm-np" noteLinks={note.links} />
            </div>
          )}
          <Suggestions note={note} base={base} onSuggestion={onSuggestion} />
          <div className="mt-2 flex items-center gap-3 text-[11.5px] text-muted">
            <span title={note.updatedAt ? `Edited ${when(note.updatedAt)}` : undefined}>
              {when(note.createdAt)}
              {note.updatedAt ? " · edited" : ""}
            </span>
            <button type="button" onClick={() => setEditing(true)} className="hover:text-ink cursor-pointer">
              Edit
            </button>
            {(note.text || note.quote) && (
              <button type="button" onClick={onAsk} className="hover:text-ink cursor-pointer">
                Ask about this
              </button>
            )}
            <button type="button" onClick={onDelete} className="hover:text-error cursor-pointer">
              Delete
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Editing a note, with the same "#" link picker as the composer (side panel and notebook). */
export function NoteEditor({
  note,
  here,
  onSave,
  onDone,
  className = "mt-1",
}: {
  note: Note;
  here: Here;
  onSave: (text: string, links: NoteLink[]) => Promise<void>;
  onDone: () => void;
  className?: string;
}) {
  const [text, setText] = useState(note.text);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const mentions = useMentions({ value: text, setValue: setText, input: box, here, enabled: true, mode: "links", initialLinks: note.links });

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(text, mentions.links);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={className}>
      {mentions.menu && <MentionMenu menu={mentions.menu} />}
      <textarea
        ref={box}
        autoFocus
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          mentions.track(e.target);
        }}
        onSelect={(e) => mentions.track(e.currentTarget)}
        onKeyDown={(e) => {
          if (mentions.onKeyDown(e)) return;
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          if (e.key === "Escape") onDone();
        }}
        rows={Math.min(10, Math.max(3, text.split("\n").length + 1))}
        className="w-full resize-y rounded-[6px] border border-line bg-surface px-2.5 py-2 text-[13.5px] leading-relaxed outline-none focus:border-accent"
      />
      {error && <div className="mt-1 text-[12px] text-error">{error}</div>}
      <div className="mt-1.5 flex items-center gap-3 text-[12px]">
        <button type="button" onClick={save} disabled={saving} className="font-medium text-accent hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer">
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="text-muted hover:text-ink cursor-pointer">
          Cancel
        </button>
        <span className="text-muted"># to link · ⌘↵ to save</span>
      </div>
    </div>
  );
}

/**
 * "Related?" links the AI found for this note, across all the learner's
 * courses. Looked for once per note text; nothing shows when nothing fits.
 */
function Suggestions({ note, base, onSuggestion }: { note: Note; base: string; onSuggestion: (s: NoteSuggestion, keep: boolean) => Promise<void> }) {
  const [fetched, setFetched] = useState<NoteSuggestion[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const asked = useRef<string | null>(null);
  const worthAsking = plainNote(note.text).trim().length >= 25 || !!note.quote;

  useEffect(() => {
    if (note.suggestions || !worthAsking || asked.current === note.text) return;
    asked.current = note.text;
    api<{ suggestions: NoteSuggestion[] }>(`${base}/notes/${note.id}/suggest`, { method: "POST" }).then(
      (r) => setFetched(r.suggestions),
      () => undefined,
    );
  }, [note.suggestions, note.text, note.id, base, worthAsking]);

  const linked = new Set((note.links ?? []).map(linkKey));
  const list = (note.suggestions ?? fetched ?? []).filter((s) => !linked.has(linkKey(s)));
  if (!list.length) return null;

  async function act(s: NoteSuggestion, keep: boolean) {
    setBusy(linkKey(s));
    try {
      await onSuggestion(s, keep);
      setFetched((f) => f?.filter((x) => linkKey(x) !== linkKey(s)) ?? null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {list.map((s) => (
        <div key={linkKey(s)} className="rounded-[6px] border border-dashed border-amber/50 bg-[#fbf8f1] px-2.5 py-1.5 text-[12px] leading-snug">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[10.5px] font-medium uppercase tracking-[0.08em] text-warning">Related?</span>
            <span className="min-w-0 truncate font-medium text-ink" title={s.label}>
              #{s.label}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button type="button" disabled={!!busy} onClick={() => act(s, true)} className="font-medium text-accent hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer">
                Link
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => act(s, false)}
                aria-label={`Dismiss suggestion ${s.label}`}
                className="text-muted hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                ×
              </button>
            </span>
          </div>
          {s.reason && <div className="mt-0.5 text-muted">{s.reason}</div>}
        </div>
      ))}
    </div>
  );
}

/** "Linked from": notes elsewhere (this course or another) that link here. */
export function Backlinks({ links, courseId, className = "" }: { links: Connection[]; courseId: string; className?: string }) {
  if (!links.length) return null;
  return (
    <div className={className}>
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">Linked from</div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {links.map((c) => (
          <li key={c.id} className="border-l-2 border-accent-light pl-2.5">
            <Link
              href={notebookHref({ courseId: c.courseId, topicId: c.fromTopicId, scopeId: c.fromScopeId }, c.noteId)}
              className="block text-[12.5px] leading-snug text-ink hover:text-accent"
            >
              {c.question}
            </Link>
            <div className="mt-0.5 truncate text-[11.5px] text-muted">
              {c.courseId === courseId && c.fromTitle ? c.fromTitle.split(" › ").slice(1).join(" › ") : c.fromTitle}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
