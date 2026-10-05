"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, scopePath, streamPost, type RoutingSuggestion, type ThreadPatchResponse } from "@/lib/client";
import type { Connection, Course, Scope, Thread, Topic } from "@/lib/types";
import { Markdown } from "../Markdown";
import { useConfirm } from "../ConfirmDialog";
import { ErrorNote, Label } from "../ui";
import { uploadImage } from "@/lib/uploads";
import { AttachButton, AttachmentPreviews, DropZone, ThreadImages, useAttachments, useWindowFileDrag } from "./Attachments";
import {
  CameraIcon,
  CommandMenu,
  POLAROID,
  PolaroidChip,
  PolaroidDeveloping,
  PolaroidPrint,
  RealFigure,
  isCommandPrefix,
  parsePolaroid,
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
}

/** Inserts the @polaroid command at the start of a draft (keeps what was typed). */
const withPolaroid = (d: string) => (parsePolaroid(d) !== null ? d : `${POLAROID} ${d.trim()}`.trimEnd() + " ");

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
 * The scope's discussion as threads (spec §5.4): each question opens a
 * collapsible thread and its follow-ups stay inside it. User questions are
 * quiet; answers are dominant; routing reads as a margin annotation (§13.5).
 */
export function ThreadsPanel({
  course,
  topic,
  scope,
  connections,
  focusThreadId,
  onChanged,
}: {
  course: Course;
  topic: Topic;
  scope: Scope;
  connections: Connection[];
  focusThreadId?: string;
  onChanged: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(focusThreadId ? [focusThreadId] : []));
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const composer = useAttachments();
  const [quota, setQuota] = usePolaroidQuota();
  const [menuDismissed, setMenuDismissed] = useState(false);
  const draftBox = useRef<HTMLTextAreaElement>(null);
  const polaroidMode = parsePolaroid(draft) !== null;
  const showMenu = isCommandPrefix(draft) && !menuDismissed;
  const polaroidBlocked = !!quota && (!quota.configured || quota.remaining === 0);

  function pickPolaroid() {
    setDraft((d) => (isCommandPrefix(d) ? `${POLAROID} ` : withPolaroid(d)));
    setMenuDismissed(false);
    requestAnimationFrame(() => {
      const el = draftBox.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }
  const draggingFiles = useWindowFileDrag();
  const listEnd = useRef<HTMLDivElement>(null);
  const [confirm, confirmDialog] = useConfirm();
  const base = scopePath(course.id, topic.id, scope.id);

  useEffect(() => {
    if (focusThreadId) document.getElementById(`thread-${focusThreadId}`)?.scrollIntoView({ block: "center" });
  }, [focusThreadId]);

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
      const r = await api<{ threadId: string; remaining: number; limit: number }>(`${base}/polaroid`, { body: { threadId, request } });
      setQuota((q) => (q ? { ...q, remaining: r.remaining, limit: r.limit } : q));
      setOpen(new Set([r.threadId]));
      await onChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      if (/polaroids for today/.test(message)) setQuota((q) => (q ? { ...q, remaining: 0 } : q));
    } finally {
      setPending(null);
    }
  }

  async function ask(question: string, threadId: string | null, outgoing: Outgoing = NONE) {
    const request = parsePolaroid(question);
    if (request !== null) return develop(request, threadId);
    if ((!question.trim() && !outgoing.files.length) || pending) return;
    setError(null);
    setPending({ threadId, question, text: "", routing: null, previews: outgoing.previews });
    // A new question collapses earlier threads so the new one has the stage.
    if (!threadId) setOpen(new Set());
    if (!threadId) setTimeout(() => listEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 0);
    try {
      const images = await Promise.all(outgoing.files.map(uploadImage));
      const res = await streamPost(`${base}/threads`, { threadId, question, images }, (text) =>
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

  const incoming = connections.filter((c) => c.toTopicId === topic.id);
  // Accordion: opening a thread closes the others.
  const toggle = (id: string) => setOpen((o) => (o.has(id) ? new Set() : new Set([id])));

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <DropZone active={draggingFiles && !pending} full={composer.full} onFiles={composer.add} />
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div className="flex items-baseline justify-between">
          <Label>Threads</Label>
          {scope.threads.length > 0 && <span className="text-[12px] tabular-nums text-muted">{scope.threads.length}</span>}
        </div>

        {scope.threads.length === 0 && !pending && (
          <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
            Ask anything about <span className="text-ink">{scope.title}</span>. Each question becomes its own thread, so follow-ups never bury the
            main line.
          </p>
        )}

        <div className="mt-3 flex flex-col">
          {scope.threads.map((t) => (
            <ThreadItem
              key={t.id}
              thread={t}
              course={course}
              topic={topic}
              open={open.has(t.id)}
              highlight={t.id === focusThreadId}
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
              <Question text={pending.question} previews={pending.previews} />
              {pending.polaroid ? <PolaroidDeveloping /> : <Answer text={pending.text} streaming />}
            </div>
          )}
          <div ref={listEnd} />
        </div>

        {error && (
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        )}

        {incoming.length > 0 && (
          <div className="mt-8">
            <Label>Connected from other topics</Label>
            <ul className="mt-2 flex flex-col gap-2">
              {incoming.map((c) => {
                const from = course.topics.find((t) => t.id === c.fromTopicId);
                return (
                  <li key={c.id} className="border-l-2 border-accent-light pl-3">
                    <Link
                      href={`/course/${course.id}/${c.fromTopicId}?scope=${c.fromScopeId}&thread=${c.threadId}`}
                      className="block text-[13.5px] leading-snug text-ink hover:text-accent"
                    >
                      {c.question}
                    </Link>
                    <div className="mt-0.5 text-[12px] text-muted">from {from?.title ?? "another topic"}</div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <form
        className="border-t border-line bg-surface px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim() && !composer.items.length) return;
          const q = draft;
          if (polaroidMode && polaroidBlocked) return;
          setDraft("");
          // Polaroids are generated from the description; attachments stay for the next question.
          ask(q, null, polaroidMode ? NONE : composer.take());
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          composer.add(e.dataTransfer.files);
        }}
      >
        {showMenu && <CommandMenu quota={quota} onPick={pickPolaroid} />}
        {polaroidMode && <PolaroidChip quota={quota} />}
        <AttachmentPreviews items={composer.items} onRemove={composer.remove} />
        {composer.error && <div className="mt-1 text-[12px] text-error">{composer.error}</div>}
        <textarea
          ref={draftBox}
          onPaste={composer.onPaste}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (!isCommandPrefix(e.target.value)) setMenuDismissed(false);
          }}
          onKeyDown={(e) => {
            if (showMenu && (e.key === "Tab" || e.key === "Enter")) {
              e.preventDefault();
              pickPolaroid();
              return;
            }
            if (showMenu && e.key === "Escape") {
              setMenuDismissed(true);
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={2}
          placeholder={`Ask about ${scope.title}… or type @polaroid for an image`}
          className={`w-full resize-none bg-transparent text-[14.5px] leading-relaxed outline-none placeholder:text-[#a3a19b] ${composer.items.length ? "mt-2" : ""}`}
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <AttachButton onFiles={composer.add} disabled={!!pending || composer.full} />
            <PolaroidButton onClick={pickPolaroid} disabled={!!pending} />
            <span className="truncate text-[11.5px] text-muted">Enter to ask · Shift+Enter for a new line · @polaroid for an image</span>
          </div>
          <button
            type="submit"
            disabled={(!draft.trim() && !composer.items.length) || !!pending || (polaroidMode && polaroidBlocked)}
            className="shrink-0 rounded-[6px] px-2 py-1 text-[13px] font-medium text-accent hover:bg-accent-light/50 disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            {polaroidMode ? "Develop polaroid →" : "New thread →"}
          </button>
        </div>
      </form>
      {confirmDialog}
    </div>
  );
}

/** The learner's question: quiet, tinted, clearly "yours" (spec §13.5). */
function Question({ text, images, previews }: { text: string; images?: string[]; previews?: string[] }) {
  return (
    <div className="rounded-[6px] bg-[#eeece5] px-3 py-2">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">You asked</div>
      {text && <div className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-snug text-ink/80">{text}</div>}
      <ThreadImages paths={images} previews={previews?.length ? previews : undefined} />
    </div>
  );
}

/** NorthPole's answer: the dominant voice, anchored by a forest-green rule. */
function Answer({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className="mt-2.5 border-l-2 border-accent/70 pl-3">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-accent">NorthPole</div>
      <div className={`mt-1 ${streaming ? "caret" : ""}`}>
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
}: {
  thread: Thread;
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
            first?.text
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
                <Question text={m.text} images={m.images} />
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
            {parsePolaroid(follow) !== null && <PolaroidChip quota={quota} />}
            <AttachmentPreviews items={followAtt.items} onRemove={followAtt.remove} />
            {followAtt.error && <div className="mt-1 text-[12px] text-error">{followAtt.error}</div>}
            <div className={`flex items-center gap-1 ${followAtt.items.length ? "mt-2" : ""}`}>
              <input
                value={follow}
                onChange={(e) => setFollow(e.target.value)}
                onPaste={followAtt.onPaste}
                disabled={busy}
                placeholder="Follow up, or @polaroid for an image…"
                className="h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-accent disabled:opacity-60"
              />
              <AttachButton small onFiles={followAtt.add} disabled={busy || followAtt.full} />
              <PolaroidButton small onClick={() => setFollow(withPolaroid)} disabled={busy} />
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
