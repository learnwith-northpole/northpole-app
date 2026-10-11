"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { nodeKey } from "@/lib/graph";
import type { Course, Scope, Topic } from "@/lib/types";
import { ErrorNote, Spinner } from "../ui";
import { neighbourhood, useGraph } from "./data";
import { EdgeLegend, GraphView, courseColors, type Selection } from "./GraphView";
import { SelectionCard } from "./SelectionCard";

/**
 * The local graph (side panel "Map" tab): what this concept - or its whole
 * topic - connects to, one or two steps out, across all courses.
 */
export function LocalGraph({ course, topic, scope }: { course: Course; topic: Topic; scope: Scope }) {
  const { data, error, reload } = useGraph();
  const [center, setCenter] = useState<"concept" | "topic">("concept");
  const [depth, setDepth] = useState(1);
  const [selection, setSelection] = useState<Selection>(null);

  const focus = center === "concept" ? nodeKey(course.id, topic.id, scope.id) : nodeKey(course.id, topic.id);
  const local = useMemo(() => (data ? neighbourhood(data.nodes, data.edges, focus, depth) : null), [data, focus, depth]);
  const colors = useMemo(() => courseColors(data?.courses ?? []), [data]);
  const links = local?.edges.filter((e) => e.kind !== "tree") ?? [];
  const kinds = [...new Set(local?.edges.map((e) => e.kind) ?? [])];

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <Segmented value={center} onChange={setCenter} options={[["concept", "This concept"], ["topic", "This topic"]]} />
        <Segmented value={String(depth)} onChange={(v) => setDepth(Number(v))} options={[["1", "1 step"], ["2", "2 steps"]]} />
      </div>

      <div className="relative mt-3 h-[340px] overflow-hidden rounded-[8px] border border-line bg-[#fbfaf7]">
        {error && (
          <div className="p-4">
            <ErrorNote message={error} onRetry={reload} />
          </div>
        )}
        {!data && !error && (
          <div className="flex h-full items-center justify-center text-muted">
            <Spinner />
          </div>
        )}
        {local && (
          <GraphView
            nodes={local.nodes}
            edges={local.edges}
            colors={colors}
            focus={focus}
            labels="all"
            selected={selection}
            onSelect={setSelection}
          />
        )}
      </div>

      {local && links.length === 0 && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          No links yet. Type <span className="text-ink">#</span> in a note or question to connect this to another topic or course.
        </p>
      )}
      <EdgeLegend kinds={kinds} className="mt-2" />
      {data && (
        <SelectionCard
          selection={selection}
          data={data}
          onChanged={() => {
            setSelection(null);
            reload();
          }}
          className="mt-3"
        />
      )}
      <Link href="/map" className="mt-3 inline-block text-[12.5px] text-muted hover:text-accent">
        Open the full knowledge map →
      </Link>
    </div>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex items-center gap-0.5 rounded-[6px] bg-[#efede7] p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`h-6 rounded-[5px] px-2 font-medium cursor-pointer ${value === v ? "bg-surface text-ink shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
