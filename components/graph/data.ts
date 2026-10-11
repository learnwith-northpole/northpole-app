"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { GraphData, GraphEdge, GraphNode } from "@/lib/graph";

/** The learner's knowledge graph, fetched fresh when a graph opens (it changes as they learn). */
export function useGraph() {
  const [data, setData] = useState<GraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      api<GraphData>("/api/graph").then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, reload };
}

const topicOf = (key: string) => key.replace(/^s:([^/]+\/[^/]+)\/.*$/, "t:$1");

/**
 * Hides concept nodes (except those under `expanded` topics) and lifts their
 * edges onto their topic, so the map stays readable at topic level.
 */
export function collapse(nodes: GraphNode[], edges: GraphEdge[], showConcepts: boolean, expanded: Set<string>) {
  const keep = (n: GraphNode) => n.kind !== "concept" || showConcepts || expanded.has(topicOf(n.key));
  const kept = nodes.filter(keep);
  const present = new Set(kept.map((n) => n.key));
  const lift = (key: string) => (present.has(key) ? key : topicOf(key));
  const merged = new Map<string, GraphEdge>();
  for (const e of edges) {
    const source = lift(e.source);
    const target = lift(e.target);
    if (source === target || !present.has(source) || !present.has(target)) continue;
    const key = `${e.kind}|${source}|${target}`;
    const m = merged.get(key);
    if (m) m.count += e.count;
    else merged.set(key, { ...e, key, source, target });
  }
  return { nodes: kept, edges: [...merged.values()] };
}

/**
 * The part of the graph within `depth` steps of `center`. Course hubs are
 * included when linked, but never walked through (they'd pull in everything).
 */
export function neighbourhood(nodes: GraphNode[], edges: GraphEdge[], center: string, depth: number, limit = 70) {
  const adjacent = new Map<string, string[]>();
  for (const e of edges) {
    if (e.kind === "tree" && (e.source.startsWith("c:") || e.target.startsWith("c:"))) continue;
    adjacent.set(e.source, [...(adjacent.get(e.source) ?? []), e.target]);
    adjacent.set(e.target, [...(adjacent.get(e.target) ?? []), e.source]);
  }
  const seen = new Set([center]);
  let frontier = [center];
  for (let d = 0; d < depth && seen.size < limit; d++) {
    const next: string[] = [];
    for (const k of frontier) {
      if (k.startsWith("c:") && k !== center) continue;
      for (const n of adjacent.get(k) ?? []) {
        if (seen.has(n) || seen.size >= limit) continue;
        seen.add(n);
        next.push(n);
      }
    }
    frontier = next;
  }
  return {
    nodes: nodes.filter((n) => seen.has(n.key)),
    edges: edges.filter((e) => seen.has(e.source) && seen.has(e.target)),
  };
}

export const lessonHref = (n: GraphNode) =>
  n.topicId ? `/course/${n.courseId}/${n.topicId}${n.scopeId ? `?scope=${n.scopeId}` : ""}` : `/course/${n.courseId}`;

const STATE: Record<GraphNode["state"], string> = { done: "Learned", skipped: "Skipped", started: "In progress", untouched: "Not started" };
export const stateLabel = (n: GraphNode) => (n.kind === "course" ? "Course" : STATE[n.state]);

/** Keep or dismiss an AI-suggested link (or remove a kept one). */
export function actOnSuggestion(e: GraphEdge, action: "keep" | "dismiss" | "remove") {
  return api("/api/graph/suggest", { method: "PATCH", body: { id: e.connectionId, courseId: e.courseId, action } });
}
