import { topicState } from "./progress";
import type { Connection, Course, DB, Scope } from "./types";

// The learner's knowledge graph: courses, topics and concepts as nodes; the
// roadmap, connections, # references, note links, level-ups and AI
// suggestions as edges. Built on the server, drawn by components/graph.

export type NodeKind = "course" | "topic" | "concept";
export type NodeState = "done" | "skipped" | "started" | "untouched";
export type EdgeKind = "tree" | "levelup" | "connection" | "reference" | "note" | "suggested" | "linked";

export interface GraphNode {
  key: string;
  kind: NodeKind;
  label: string;
  courseId: string;
  topicId?: string;
  scopeId?: string;
  state: NodeState;
  notes: number;
}

export interface GraphEdge {
  key: string;
  source: string;
  target: string;
  kind: EdgeKind;
  /** How many links of this kind join the two (e.g. several notes). */
  count: number;
  reason?: string;
  /** For AI suggestions: the connection to keep or dismiss, and its course. */
  connectionId?: string;
  courseId?: string;
}

export interface GraphData {
  courses: { id: string; title: string }[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const nodeKey = (courseId: string, topicId?: string, scopeId?: string) =>
  scopeId ? `s:${courseId}/${topicId}/${scopeId}` : topicId ? `t:${courseId}/${topicId}` : `c:${courseId}`;

const scopeState = (s: Scope): NodeState =>
  s.status === "done" || s.status === "known" ? "done" : s.status === "skipped" ? "skipped" : s.status === "in_progress" ? "started" : "untouched";

/** The two ends of a connection, as node keys. */
export function connectionEnds(c: Connection): [string, string] {
  const from = c.fromScopeId ? nodeKey(c.courseId, c.fromTopicId, c.fromScopeId) : nodeKey(c.courseId, c.fromTopicId);
  const to = nodeKey(c.toCourseId ?? c.courseId, c.toTopicId, c.toTopicId ? c.toScopeId : undefined);
  return [from, to];
}

export function buildGraph(db: DB): GraphData {
  const courses = db.courses.filter((c) => c.status === "active");
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const edge = (source: string, target: string, kind: EdgeKind, extra: Partial<GraphEdge> = {}) => {
    if (source === target || !nodes.has(source) || !nodes.has(target)) return;
    const key = `${kind}|${source}|${target}`;
    const e = edges.get(key);
    if (e) e.count += 1;
    else edges.set(key, { key, source, target, kind, count: 1, ...extra });
  };

  for (const c of courses) {
    const notes = (t: Course["topics"][number]) => (t.scopes ?? []).reduce((n, s) => n + (s.notes?.length ?? 0), 0);
    nodes.set(nodeKey(c.id), { key: nodeKey(c.id), kind: "course", label: c.title, courseId: c.id, state: "started", notes: c.topics.reduce((n, t) => n + notes(t), 0) });
    for (const t of c.topics) {
      const tk = nodeKey(c.id, t.id);
      nodes.set(tk, { key: tk, kind: "topic", label: t.title, courseId: c.id, topicId: t.id, state: topicState(t), notes: notes(t) });
      for (const s of t.scopes ?? []) {
        const sk = nodeKey(c.id, t.id, s.id);
        nodes.set(sk, { key: sk, kind: "concept", label: s.title, courseId: c.id, topicId: t.id, scopeId: s.id, state: scopeState(s), notes: s.notes?.length ?? 0 });
      }
    }
  }

  for (const c of courses) {
    if (c.basedOn) edge(nodeKey(c.basedOn.courseId), nodeKey(c.id), "levelup");
    for (const t of c.topics) {
      edge(nodeKey(c.id), nodeKey(c.id, t.id), "tree");
      for (const s of t.scopes ?? []) edge(nodeKey(c.id, t.id), nodeKey(c.id, t.id, s.id), "tree");
    }
  }

  for (const x of db.connections) {
    if (x.dismissed) continue;
    const [from, to] = connectionEnds(x);
    edge(from, to, x.via ?? "connection", x.via === "suggested" || x.via === "linked" ? { reason: x.reason, connectionId: x.id, courseId: x.courseId } : {});
  }

  return {
    courses: courses.map((c) => ({ id: c.id, title: c.title })),
    nodes: [...nodes.values()],
    edges: [...edges.values()],
  };
}

/** Numbered lines describing the learner's courses, topics and concepts, for the AI to pick from. */
export function outlineCandidates(db: DB, skip: (key: string) => boolean, limit = 320) {
  const items: { key: string; courseId: string; topicId?: string; scopeId?: string; path: string[]; line: string }[] = [];
  for (const c of db.courses.filter((c) => c.status === "active")) {
    const add = (topicId: string | undefined, scopeId: string | undefined, path: string[], kind: string, detail = "") => {
      const key = nodeKey(c.id, topicId, scopeId);
      if (skip(key) || items.length >= limit) return;
      items.push({ key, courseId: c.id, topicId, scopeId, path, line: `[${items.length}] ${kind}: ${path.join(" › ")}${detail ? ` - ${detail}` : ""}` });
    };
    add(undefined, undefined, [c.title], "Course");
    for (const t of c.topics) {
      add(t.id, undefined, [c.title, t.title], "Topic", t.summary.slice(0, 100));
      for (const s of t.scopes ?? []) add(t.id, s.id, [c.title, t.title, s.title], "Concept", s.brief.slice(0, 80));
    }
  }
  return items;
}
