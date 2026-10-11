"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { track } from "@/lib/analytics";
import { api } from "@/lib/client";
import { AppShell } from "../AppShell";
import { Button, ErrorNote, Label, Spinner } from "../ui";
import { collapse, useGraph } from "./data";
import { EdgeLegend, GraphView, courseColors, type Selection } from "./GraphView";
import { SelectionCard } from "./SelectionCard";

/**
 * The global knowledge map: every course, topic and (on demand) concept, and
 * everything that connects them. Starts at topic level so it stays readable;
 * courses can be hidden, single topics opened up, and the AI asked for links.
 */
export function KnowledgeMap() {
  const { data, error, reload } = useGraph();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showConcepts, setShowConcepts] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selection, setSelection] = useState<Selection>(null);
  const [suggesting, setSuggesting] = useState<string | null>(null);

  const colors = useMemo(() => courseColors(data?.courses ?? []), [data]);
  const shown = useMemo(() => {
    if (!data) return null;
    const nodes = data.nodes.filter((n) => !hidden.has(n.courseId));
    const edges = data.edges.filter((e) => showSuggestions || e.kind !== "suggested");
    return collapse(nodes, edges, showConcepts, expanded);
  }, [data, hidden, showConcepts, showSuggestions, expanded]);

  const links = data?.edges.filter((e) => e.kind !== "tree") ?? [];
  const pending = links.filter((e) => e.kind === "suggested").length;
  const kinds = [...new Set(shown?.edges.map((e) => e.kind) ?? [])];

  async function suggest() {
    setSuggesting("Looking across your courses…");
    try {
      const { added } = await api<{ added: number }>("/api/graph/suggest", { method: "POST" });
      track("map_suggest", { added });
      setSuggesting(added ? null : "No new connections found - try again after learning more.");
      setShowSuggestions(true);
      await reload();
      if (!added) setTimeout(() => setSuggesting(null), 4000);
    } catch (e) {
      setSuggesting(e instanceof Error ? e.message : String(e));
      setTimeout(() => setSuggesting(null), 5000);
    }
  }

  const selectedTopic = selection?.type === "node" && selection.node.kind === "topic" ? selection.node.key : null;

  return (
    <AppShell>
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-line px-5 pb-4 pt-6 md:px-8">
          <Label>Knowledge map</Label>
          <div className="mt-1.5 flex flex-wrap items-end justify-between gap-3">
            <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight">Everything you&apos;re learning, connected</h1>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={suggest} disabled={!!suggesting || !data || data.courses.length === 0}>
                {suggesting === "Looking across your courses…" ? "Looking…" : "Suggest connections"}
              </Button>
            </div>
          </div>
          {data && data.courses.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px]">
              <div className="flex flex-wrap gap-1.5">
                {data.courses.map((c) => {
                  const off = hidden.has(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={!off}
                      onClick={() =>
                        setHidden((h) => {
                          const next = new Set(h);
                          if (off) next.delete(c.id);
                          else next.add(c.id);
                          return next;
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 cursor-pointer ${off ? "border-line text-muted" : "border-line bg-surface text-ink"}`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: off ? "#D9D6CE" : colors.get(c.id) }} />
                      {c.title}
                    </button>
                  );
                })}
              </div>
              <label className="inline-flex items-center gap-1.5 text-muted cursor-pointer">
                <input type="checkbox" checked={showConcepts} onChange={(e) => setShowConcepts(e.target.checked)} className="accent-[#173F35]" />
                Concepts
              </label>
              <label className="inline-flex items-center gap-1.5 text-muted cursor-pointer">
                <input type="checkbox" checked={showSuggestions} onChange={(e) => setShowSuggestions(e.target.checked)} className="accent-[#C58A32]" />
                AI suggestions{pending ? ` (${pending})` : ""}
              </label>
              <span className="text-muted">
                {links.length} connection{links.length === 1 ? "" : "s"}
              </span>
            </div>
          )}
          {suggesting && suggesting !== "Looking across your courses…" && <p className="mt-2 text-[12.5px] text-muted">{suggesting}</p>}
        </header>

        <div className="relative min-h-[420px] flex-1 bg-[#fbfaf7]">
          {error && (
            <div className="p-8">
              <ErrorNote message={error} onRetry={reload} />
            </div>
          )}
          {!data && !error && (
            <div className="flex h-full items-center justify-center text-muted">
              <Spinner />
            </div>
          )}
          {data && data.courses.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="font-serif text-[20px] font-semibold">Your map starts with your first course</div>
              <p className="mt-1 max-w-md text-[14px] text-muted">Each course, topic and concept becomes a point here, and the links you make in notes and questions join them up.</p>
              <Link href="/" className="mt-4 text-[13.5px] font-medium text-accent hover:underline underline-offset-2">
                Start a course →
              </Link>
            </div>
          )}
          {shown && shown.nodes.length > 0 && (
            <GraphView nodes={shown.nodes} edges={shown.edges} colors={colors} selected={selection} onSelect={setSelection} className="absolute inset-0" />
          )}
          {shown && shown.nodes.length > 0 && (
            <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
              <EdgeLegend kinds={kinds} className="pointer-events-auto rounded-[6px] bg-[#fbfaf7]/90 px-2 py-1" />
              <span className="pointer-events-auto rounded-[6px] bg-[#fbfaf7]/90 px-2 py-1 text-[11px] text-muted">
                Scroll to zoom · drag to move · double-click to fit
              </span>
            </div>
          )}
          {data && (
            <SelectionCard
              selection={selection}
              data={data}
              onChanged={() => {
                setSelection(null);
                reload();
              }}
              className="absolute right-4 top-4 w-[280px] max-w-[calc(100%-2rem)]"
              extra={
                selectedTopic && !showConcepts ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((x) => {
                        const next = new Set(x);
                        if (next.has(selectedTopic)) next.delete(selectedTopic);
                        else next.add(selectedTopic);
                        return next;
                      })
                    }
                    className="text-muted hover:text-ink cursor-pointer"
                  >
                    {expanded.has(selectedTopic) ? "Hide concepts" : "Show concepts"}
                  </button>
                ) : null
              }
            />
          )}
        </div>
      </div>
    </AppShell>
  );
}
