"use client";

import Link from "next/link";
import { useState } from "react";
import { track } from "@/lib/analytics";
import type { GraphData } from "@/lib/graph";
import { notebookHref } from "@/lib/noteLinks";
import { actOnSuggestion, lessonHref, stateLabel } from "./data";
import { EDGE_STYLE, type Selection } from "./GraphView";

/** What's selected in a graph, with where to go from it (or keep/dismiss for an AI suggestion). */
export function SelectionCard({
  selection,
  data,
  onChanged,
  extra,
  className = "",
}: {
  selection: Selection;
  data: GraphData;
  onChanged: () => void;
  extra?: React.ReactNode;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  if (!selection) return null;
  const name = (key: string) => data.nodes.find((n) => n.key === key);
  const course = (id: string) => data.courses.find((c) => c.id === id)?.title ?? "";

  if (selection.type === "edge") {
    const e = selection.edge;
    const [a, b] = [name(e.source), name(e.target)];
    async function act(action: "keep" | "dismiss" | "remove") {
      setBusy(true);
      try {
        await actOnSuggestion(e, action);
        track(`map_suggestion_${action}`);
        onChanged();
      } finally {
        setBusy(false);
      }
    }
    return (
      <div className={`rounded-[8px] border border-line bg-surface p-3 text-[13px] shadow-[0_8px_24px_rgba(23,23,23,0.08)] ${className}`}>
        <div className="text-[10.5px] font-medium uppercase tracking-[0.08em]" style={{ color: EDGE_STYLE[e.kind].stroke }}>
          {EDGE_STYLE[e.kind].label}
        </div>
        <div className="mt-1 font-medium leading-snug text-ink">
          {a?.label} ↔ {b?.label}
        </div>
        {e.reason && <p className="mt-1 leading-snug text-muted">{e.reason}</p>}
        <div className="mt-2.5 flex gap-3 text-[12.5px]">
          {e.kind === "suggested" ? (
            <>
              <button type="button" disabled={busy} onClick={() => act("keep")} className="font-medium text-accent hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer">
                Keep link
              </button>
              <button type="button" disabled={busy} onClick={() => act("dismiss")} className="text-muted hover:text-ink disabled:opacity-50 cursor-pointer">
                Dismiss
              </button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => act("remove")} className="text-muted hover:text-error disabled:opacity-50 cursor-pointer">
              Remove link
            </button>
          )}
        </div>
      </div>
    );
  }

  const n = selection.node;
  const path = [n.kind !== "course" ? course(n.courseId) : "", n.kind === "concept" ? name(`t:${n.courseId}/${n.topicId}`)?.label : ""].filter(Boolean);
  return (
    <div className={`rounded-[8px] border border-line bg-surface p-3 text-[13px] shadow-[0_8px_24px_rgba(23,23,23,0.08)] ${className}`}>
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
        {n.kind === "concept" ? "Concept" : n.kind === "topic" ? "Topic" : "Course"} · {stateLabel(n)}
      </div>
      <div className="mt-1 font-medium leading-snug text-ink">{n.label}</div>
      {path.length > 0 && <div className="truncate text-[12px] text-muted">{path.join(" › ")}</div>}
      <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
        <Link href={lessonHref(n)} className="font-medium text-accent hover:underline underline-offset-2">
          {n.kind === "course" ? "Open course" : "Open lesson"} →
        </Link>
        <Link href={notebookHref(n)} className="text-muted hover:text-ink">
          Notes{n.notes ? ` (${n.notes})` : ""}
        </Link>
        {extra}
      </div>
    </div>
  );
}
