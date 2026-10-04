"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, coursePath } from "@/lib/client";
import { resumePoint, topicState } from "@/lib/progress";
import type { Course } from "@/lib/types";
import { useConfirm } from "./ConfirmDialog";
import { Button, ErrorNote, Label } from "./ui";

interface Row {
  key: string;
  id?: string;
  title: string;
  summary: string;
  progress: boolean;
}

/** Editable roadmap (spec §4.2, §4.3, §5.5): rename, reorder, add, remove. */
export function RoadmapEditor({ course, onSaved }: { course: Course; onSaved?: (c: Course) => void }) {
  const router = useRouter();
  const draft = course.status === "draft";
  const [title, setTitle] = useState(course.title);
  const [tagline, setTagline] = useState(course.tagline);
  const [rows, setRows] = useState<Row[]>(() =>
    course.topics.map((t) => ({ key: t.id, id: t.id, title: t.title, summary: t.summary, progress: topicState(t) !== "untouched" })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const move = (i: number, d: -1 | 1) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const [confirm, confirmDialog] = useConfirm();
  const removeRow = async (i: number) => {
    const row = rows[i];
    if (
      row.progress &&
      !(await confirm({
        title: `Remove "${row.title}"?`,
        body: "This topic has progress. Removing it deletes its threads and recall cards when you save the roadmap.",
        confirmLabel: "Remove topic",
        danger: true,
      }))
    )
      return;
    setRows((r) => r.filter((_, j) => j !== i));
  };

  async function save(activate: boolean) {
    setBusy(true);
    setError(null);
    try {
      const { course: saved } = await api<{ course: Course }>(coursePath(course.id), {
        method: "PATCH",
        body: { title, tagline, topics: rows.map(({ id, title, summary }) => ({ id, title, summary })), activate },
      });
      onSaved?.(saved);
      const resume = resumePoint(saved);
      router.push(`/course/${saved.id}/${(resume?.topic ?? saved.topics[0]).id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const valid = rows.some((r) => r.title.trim());

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 md:px-10 md:py-14">
      <Label>{draft ? "Draft roadmap" : "Edit roadmap"}</Label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Course title"
        className="mt-2 w-full bg-transparent font-serif text-[34px] font-semibold leading-tight tracking-tight outline-none"
      />
      <input
        value={tagline}
        onChange={(e) => setTagline(e.target.value)}
        aria-label="Tagline"
        placeholder="Tagline"
        className="mt-1 w-full bg-transparent font-serif text-[16px] italic text-muted outline-none"
      />
      {draft && (
        <p className="mt-5 text-[14.5px] leading-relaxed text-muted">
          This is a draft. Rename, reorder, add or remove topics until it looks like the path you want. Each topic is broken
          into concepts when you reach it.
        </p>
      )}

      <ol className="mt-8 border-t border-line">
        {rows.map((r, i) => (
          <li key={r.key} className="group flex gap-4 border-b border-line py-4">
            <span className="w-6 pt-1 text-right text-[12px] tabular-nums text-muted">{String(i + 1).padStart(2, "0")}</span>
            <div className="min-w-0 flex-1">
              <input
                value={r.title}
                onChange={(e) => update(i, { title: e.target.value })}
                placeholder="Topic title"
                aria-label={`Topic ${i + 1} title`}
                className="w-full bg-transparent text-[16px] font-medium outline-none placeholder:text-[#b9b7b0]"
              />
              <textarea
                value={r.summary}
                onChange={(e) => update(i, { summary: e.target.value })}
                placeholder="One line on what this topic covers"
                aria-label={`Topic ${i + 1} summary`}
                rows={1}
                className="mt-0.5 w-full resize-none bg-transparent text-[14px] leading-relaxed text-muted outline-none [field-sizing:content] placeholder:text-[#b9b7b0]"
              />
              {r.progress && <div className="mt-1 text-[12px] text-success">In progress</div>}
            </div>
            <div className="flex shrink-0 items-start gap-0.5 text-muted opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <IconBtn label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </IconBtn>
              <IconBtn label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                ↓
              </IconBtn>
              <IconBtn label="Remove topic" onClick={() => removeRow(i)}>
                ×
              </IconBtn>
            </div>
          </li>
        ))}
      </ol>
      {confirmDialog}
      <button
        onClick={() => setRows((r) => [...r, { key: crypto.randomUUID(), title: "", summary: "", progress: false }])}
        className="mt-3 text-[14px] text-accent hover:underline underline-offset-2 cursor-pointer"
      >
        + Add topic
      </button>

      {error && (
        <div className="mt-6">
          <ErrorNote message={error} />
        </div>
      )}
      <div className="mt-10 flex justify-end gap-2">
        {!draft && (
          <Button variant="ghost" onClick={() => router.back()} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button variant="primary" onClick={() => save(draft)} disabled={busy || !valid}>
          {busy ? "Saving…" : draft ? "Start course →" : "Save roadmap"}
        </Button>
      </div>
    </div>
  );
}

function IconBtn({ label, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...props}
      aria-label={label}
      title={label}
      className="h-7 w-7 rounded-[6px] text-[15px] hover:bg-[#efede7] hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
    >
      {children}
    </button>
  );
}
