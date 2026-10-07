"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, coursePath } from "@/lib/client";
import { resumePoint, topicState } from "@/lib/progress";
import type { Course } from "@/lib/types";
import { useConfirm } from "./ConfirmDialog";
import { Button, ErrorNote, Label } from "./ui";
import { track } from "@/lib/analytics";
import { LEVEL_NAME } from "@/lib/prompts";

interface Row {
  key: string;
  id?: string;
  title: string;
  summary: string;
  progress: boolean;
}

/** Editable roadmap (spec §4.2, §4.3, §5.5): rename, drag to reorder, add, remove. */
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
  const [confirm, confirmDialog] = useConfirm();

  // Small drag threshold so clicking into a field never starts a drag; keyboard: Space + arrows.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const update = (key: string, patch: Partial<Row>) => setRows((r) => r.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    setRows((r) => arrayMove(r, r.findIndex((x) => x.key === active.id), r.findIndex((x) => x.key === over.id)));
  }

  async function removeRow(row: Row) {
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
    setRows((r) => r.filter((x) => x.key !== row.key));
  }

  async function save(activate: boolean) {
    setBusy(true);
    setError(null);
    try {
      const { course: saved } = await api<{ course: Course }>(coursePath(course.id), {
        method: "PATCH",
        body: { title, tagline, topics: rows.map(({ id, title, summary }) => ({ id, title, summary })), activate },
      });
      track(activate ? "course_started" : "roadmap_saved", { topics: rows.length });
      onSaved?.(saved);
      const resume = resumePoint(saved);
      router.push(`/course/${saved.id}/${(resume?.topic ?? saved.topics[0]).id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const valid = rows.some((r) => r.title.trim());
  const primary = (
    <Button variant="primary" onClick={() => save(draft)} disabled={busy || !valid} className="shrink-0">
      {busy ? "Saving…" : draft ? "Start course →" : "Save roadmap"}
    </Button>
  );

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 md:px-10 md:py-14">
      <Label>{draft ? "Step 2 of 2 · Draft roadmap" : "Edit roadmap"}</Label>

      {/* Title row: the main action sits at the far right, where people look for it. */}
      <div className="mt-2 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <EditableField>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Course title"
              className="w-full bg-transparent font-serif text-[30px] font-semibold leading-tight tracking-tight outline-none md:text-[34px]"
            />
          </EditableField>
          <EditableField small>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              aria-label="Tagline"
              placeholder="Add a tagline"
              className="mt-1 w-full bg-transparent font-serif text-[16px] italic text-muted outline-none placeholder:text-[#b9b7b0]"
            />
          </EditableField>
        </div>
        <div className="hidden pt-1.5 sm:block">{primary}</div>
      </div>

      {/* Make the editing stage unmistakable. */}
      <div className="mt-6 rounded-[8px] border border-accent/20 border-l-[3px] border-l-accent bg-accent-light/40 px-5 py-4">
        <div className="flex items-center gap-2 text-[15px] font-medium text-accent">
          <PencilIcon />
          {draft ? "Make it yours before you start" : "Reshape your learning path"}
        </div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink/75">
          {draft
            ? course.basedOn
              ? `Built from your ${LEVEL_NAME[course.basedOn.aptitude]} course "${course.basedOn.title}": it skips what you've shown you know, reinforces your weak spots and goes deeper. It's a draft - shape it into the path you want.`
              : "This roadmap is a draft - nothing is locked in yet. Shape it into the path you want; each topic is broken into concepts when you reach it."
            : "Changes apply when you save. Topics you've started keep their progress."}
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-ink/70">
          <li className="flex items-center gap-1.5">
            <Kbd>Click</Kbd> any title or summary to rewrite it
          </li>
          <li className="flex items-center gap-1.5">
            <Kbd>
              <GripIcon />
            </Kbd>
            drag to reorder
          </li>
          <li className="flex items-center gap-1.5">
            <Kbd>×</Kbd> remove · <Kbd>+</Kbd> add a topic
          </li>
        </ul>
      </div>

      <DndContext id="roadmap-dnd" sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd}>
        <SortableContext items={rows.map((r) => r.key)} strategy={verticalListSortingStrategy}>
          <ol className="relative mt-6 flex flex-col gap-2">
            {rows.map((r, i) => (
              <TopicRow key={r.key} row={r} index={i} onChange={(patch) => update(r.key, patch)} onRemove={() => removeRow(r)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {confirmDialog}

      <button
        onClick={() => setRows((r) => [...r, { key: crypto.randomUUID(), title: "", summary: "", progress: false }])}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-line py-3 text-[14px] text-accent hover:border-accent/50 hover:bg-accent-light/30 cursor-pointer"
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
        {primary}
      </div>
    </div>
  );
}

function TopicRow({ row, index, onChange, onRemove }: { row: Row; index: number; onChange: (p: Partial<Row>) => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.key });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group relative flex gap-3 rounded-[8px] border bg-surface py-3.5 pl-2 pr-3 ${
        isDragging ? "z-10 border-accent/40 shadow-[0_10px_30px_rgba(23,23,23,0.12)]" : "border-line"
      }`}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag to reorder ${row.title || `topic ${index + 1}`}`}
        title="Drag to reorder"
        className={`flex w-7 shrink-0 touch-none items-start justify-center rounded-[6px] pt-1 text-[#b9b7b0] hover:bg-[#efede7] hover:text-ink ${
          isDragging ? "cursor-grabbing text-ink" : "cursor-grab"
        }`}
      >
        <GripIcon />
      </button>
      <span className="w-5 shrink-0 pt-[3px] text-right text-[12px] tabular-nums text-muted">{String(index + 1).padStart(2, "0")}</span>
      <div className="min-w-0 flex-1">
        <EditableField>
          <input
            value={row.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="Topic title"
            aria-label={`Topic ${index + 1} title`}
            className="w-full bg-transparent text-[16px] font-medium outline-none placeholder:text-[#b9b7b0]"
          />
        </EditableField>
        <EditableField small>
          <textarea
            value={row.summary}
            onChange={(e) => onChange({ summary: e.target.value })}
            placeholder="One line on what this topic covers"
            aria-label={`Topic ${index + 1} summary`}
            rows={1}
            className="mt-0.5 w-full resize-none bg-transparent text-[14px] leading-relaxed text-muted outline-none [field-sizing:content] placeholder:text-[#b9b7b0]"
          />
        </EditableField>
        {row.progress && <div className="mt-1 text-[12px] text-success">In progress</div>}
      </div>
      <button
        onClick={onRemove}
        aria-label="Remove topic"
        title="Remove topic"
        className="h-7 w-7 shrink-0 rounded-[6px] text-[16px] text-muted opacity-50 transition-opacity hover:bg-[#efede7] hover:text-error group-hover:opacity-100 focus:opacity-100 cursor-pointer"
      >
        ×
      </button>
    </li>
  );
}

/** Shows that text is editable: dashed underline + pencil on hover, solid accent line while editing. */
function EditableField({ children, small }: { children: React.ReactNode; small?: boolean }) {
  return (
    <div className="group/field relative border-b border-dashed border-transparent pr-6 transition-colors hover:border-[#cfccc3] focus-within:border-solid focus-within:border-accent">
      {children}
      <span
        className={`pointer-events-none absolute right-0 text-muted opacity-0 transition-opacity group-hover/field:opacity-100 group-focus-within/field:opacity-0 ${
          small ? "top-1" : "top-1/2 -translate-y-1/2"
        }`}
        aria-hidden
      >
        <PencilIcon size={small ? 12 : 14} />
      </span>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-accent/25 bg-surface px-1 text-[11px] font-medium text-accent">
      {children}
    </span>
  );
}

function GripIcon() {
  return (
    <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden>
      {[2, 8, 14].map((y) => (
        <g key={y}>
          <circle cx="3.5" cy={y} r="1.4" />
          <circle cx="8.5" cy={y} r="1.4" />
        </g>
      ))}
    </svg>
  );
}

function PencilIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
