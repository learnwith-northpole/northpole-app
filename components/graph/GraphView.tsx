"use client";

import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EdgeKind, GraphEdge, GraphNode } from "@/lib/graph";

// A force-directed drawing of (part of) the knowledge graph. The layout is
// computed up front so the graph appears settled and calm; dragging a node
// wakes the simulation briefly. Positions are written straight to the SVG on
// each tick, so React only re-renders for hover, selection and zoom level.

export type Selection = { type: "node"; node: GraphNode } | { type: "edge"; edge: GraphEdge } | null;

interface SimNode extends SimulationNodeDatum {
  key: string;
  r: number;
}
type SimLink = SimulationLinkDatum<SimNode> & { edge: GraphEdge };

/** One colour per course: the brand's greens and amber first, then quiet companions. */
export const COURSE_COLORS = ["#173F35", "#C58A32", "#3D5A80", "#A84B43", "#3F765B", "#7A5C8A", "#2F7A78", "#8A6D3B", "#5B6770", "#B5651D"];

export const EDGE_STYLE: Record<EdgeKind, { stroke: string; width: number; dash?: string; opacity: number; label: string }> = {
  tree: { stroke: "#D9D6CE", width: 1, opacity: 1, label: "Roadmap" },
  levelup: { stroke: "#6B6B67", width: 1.2, dash: "2 3", opacity: 0.8, label: "Levelled up from" },
  connection: { stroke: "#3F765B", width: 1.4, opacity: 0.75, label: "Question connection" },
  reference: { stroke: "#3F765B", width: 1.4, dash: "5 3", opacity: 0.75, label: "# in a question" },
  note: { stroke: "#173F35", width: 2.2, opacity: 0.9, label: "Note link" },
  linked: { stroke: "#173F35", width: 1.6, opacity: 0.75, label: "Kept AI link" },
  suggested: { stroke: "#C58A32", width: 1.5, dash: "4 4", opacity: 0.9, label: "AI suggestion" },
};

const LINK_DISTANCE: Partial<Record<EdgeKind, number>> = { tree: 46, levelup: 140 };

function radius(n: GraphNode, degree: number) {
  if (n.kind === "course") return 13;
  if (n.kind === "topic") return Math.min(13, 6 + Math.sqrt(degree) * 2);
  return Math.min(9, 3.5 + Math.sqrt(degree) * 1.5);
}

function nodePaint(n: GraphNode, color: string) {
  if (n.kind === "course") return { fill: color, stroke: color, fillOpacity: 1 };
  if (n.state === "done") return { fill: color, stroke: color, fillOpacity: 1 };
  if (n.state === "skipped") return { fill: "#FFFFFF", stroke: "#C58A32", fillOpacity: 1 };
  if (n.state === "started") return { fill: color, stroke: color, fillOpacity: 0.4 };
  return { fill: "#FFFFFF", stroke: color, fillOpacity: 1 };
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function GraphView({
  nodes,
  edges,
  colors,
  focus,
  selected,
  onSelect,
  labels = "auto",
  className = "",
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  colors: Map<string, string>;
  /** Pinned at the centre and always labelled (the local graph's subject). */
  focus?: string;
  selected?: Selection;
  onSelect?: (s: Selection) => void;
  /** "all": label every node (small graphs). "auto": courses always, topics when zoomed in, concepts on hover. */
  labels?: "all" | "auto";
  className?: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const nodeEls = useRef(new Map<string, SVGGElement>());
  const edgeEls = useRef(new Map<string, SVGLineElement[]>());
  const sim = useRef<Simulation<SimNode, SimLink> | null>(null);
  const simNodes = useRef(new Map<string, SimNode>());
  const view = useRef({ k: 1, x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [hover, setHover] = useState<string | null>(null);

  const degree = useMemo(() => {
    const d = new Map<string, number>();
    for (const e of edges) {
      if (e.kind === "tree") continue;
      d.set(e.source, (d.get(e.source) ?? 0) + e.count);
      d.set(e.target, (d.get(e.target) ?? 0) + e.count);
    }
    return d;
  }, [edges]);

  // Layout: run the simulation to rest before showing it.
  useEffect(() => {
    const prev = simNodes.current;
    const ns: SimNode[] = nodes.map((n) => {
      const old = prev.get(n.key);
      const pinned = n.key === focus;
      return { key: n.key, r: radius(n, degree.get(n.key) ?? 0), x: old?.x, y: old?.y, fx: pinned ? 0 : undefined, fy: pinned ? 0 : undefined };
    });
    const byKey = new Map(ns.map((n) => [n.key, n]));
    const ls: SimLink[] = edges.filter((e) => byKey.has(e.source) && byKey.has(e.target)).map((e) => ({ source: e.source, target: e.target, edge: e }));
    const crowd = Math.max(1, Math.sqrt(ns.length / 40));

    const s = forceSimulation<SimNode, SimLink>(ns)
      .force(
        "link",
        forceLink<SimNode, SimLink>(ls)
          .id((d) => d.key)
          .distance((l) => LINK_DISTANCE[l.edge.kind] ?? 90)
          .strength((l) => (l.edge.kind === "tree" ? 0.6 : l.edge.kind === "suggested" ? 0.08 : 0.25)),
      )
      .force("charge", forceManyBody<SimNode>().strength((d) => -60 - d.r * 14 * crowd))
      .force("collide", forceCollide<SimNode>().radius((d) => d.r + 4))
      .force("x", forceX<SimNode>(0).strength(0.04))
      .force("y", forceY<SimNode>(0).strength(0.04))
      .force("center", forceCenter(0, 0))
      .stop();
    s.tick(Math.ceil(Math.log(s.alphaMin()) / Math.log(1 - s.alphaDecay())));
    sim.current = s;
    simNodes.current = byKey;

    const draw = () => {
      for (const n of ns) nodeEls.current.get(n.key)?.setAttribute("transform", `translate(${n.x?.toFixed(1)},${n.y?.toFixed(1)})`);
      for (const l of ls) {
        const a = l.source as SimNode;
        const b = l.target as SimNode;
        for (const el of edgeEls.current.get(l.edge.key) ?? []) {
          el.setAttribute("x1", String(a.x));
          el.setAttribute("y1", String(a.y));
          el.setAttribute("x2", String(b.x));
          el.setAttribute("y2", String(b.y));
        }
      }
    };
    s.on("tick", draw);
    draw();
    fit();
    return () => {
      s.stop();
    };
    // fit() reads refs only.
  }, [nodes, edges, focus, degree]); // eslint-disable-line react-hooks/exhaustive-deps

  function apply() {
    const { k, x, y } = view.current;
    layer.current?.setAttribute("transform", `translate(${x},${y}) scale(${k})`);
  }

  /** Zoom and centre so the whole graph fits. */
  function fit() {
    const el = svg.current;
    if (!el || !simNodes.current.size) return;
    const xs = [...simNodes.current.values()];
    const minX = Math.min(...xs.map((n) => (n.x ?? 0) - n.r)) - 30;
    const maxX = Math.max(...xs.map((n) => (n.x ?? 0) + n.r)) + 90;
    const minY = Math.min(...xs.map((n) => (n.y ?? 0) - n.r)) - 24;
    const maxY = Math.max(...xs.map((n) => (n.y ?? 0) + n.r)) + 24;
    const { width, height } = el.getBoundingClientRect();
    const k = Math.min(1.3, Math.max(0.2, Math.min(width / (maxX - minX), height / (maxY - minY))));
    view.current = { k, x: width / 2 - ((minX + maxX) / 2) * k, y: height / 2 - ((minY + maxY) / 2) * k };
    apply();
    setZoom(k);
  }

  // Wheel zoom around the pointer (a native listener, so it can prevent page scroll).
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    let settle: ReturnType<typeof setTimeout>;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const v = view.current;
      const k = Math.min(4, Math.max(0.15, v.k * Math.exp(-e.deltaY * 0.0015)));
      view.current = { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
      apply();
      clearTimeout(settle);
      settle = setTimeout(() => setZoom(k), 120);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // Pointer: drag a node, or pan the background. A press without movement is a click.
  const drag = useRef<{ kind: "node" | "pan"; key?: string; sx: number; sy: number; moved: boolean; ox: number; oy: number } | null>(null);
  function toGraph(clientX: number, clientY: number) {
    const rect = svg.current!.getBoundingClientRect();
    const v = view.current;
    return { x: (clientX - rect.left - v.x) / v.k, y: (clientY - rect.top - v.y) / v.k };
  }
  function down(e: React.PointerEvent, key?: string) {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: key ? "node" : "pan", key, sx: e.clientX, sy: e.clientY, moved: false, ox: view.current.x, oy: view.current.y };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true;
    if (d.kind === "pan") {
      view.current = { ...view.current, x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy };
      apply();
      return;
    }
    const n = simNodes.current.get(d.key!);
    if (!n) return;
    const p = toGraph(e.clientX, e.clientY);
    n.fx = p.x;
    n.fy = p.y;
    sim.current?.alphaTarget(0.25).restart();
  }
  function up(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "node") {
      const n = simNodes.current.get(d.key!);
      if (n && d.key !== focus) {
        n.fx = undefined;
        n.fy = undefined;
      }
      sim.current?.alphaTarget(0);
      if (!d.moved) {
        const node = nodes.find((x) => x.key === d.key);
        if (node) onSelect?.({ type: "node", node });
      }
    } else if (!d.moved && e.target === svg.current) onSelect?.(null);
  }

  const lit = hover ?? (selected?.type === "node" ? selected.node.key : null);
  const neighbours = useMemo(() => {
    if (!lit) return null;
    const set = new Set([lit]);
    for (const e of edges) {
      if (e.source === lit) set.add(e.target);
      if (e.target === lit) set.add(e.source);
    }
    return set;
  }, [lit, edges]);
  const selectedEdge = selected?.type === "edge" ? selected.edge.key : null;

  const showLabel = (n: GraphNode) => {
    if (labels === "all" || n.kind === "course" || n.key === focus || neighbours?.has(n.key)) return true;
    return n.kind === "topic" && zoom >= 0.75;
  };

  return (
    <svg
      ref={svg}
      className={`h-full w-full touch-none select-none cursor-grab active:cursor-grabbing ${className}`}
      onPointerDown={(e) => down(e)}
      onPointerMove={move}
      onPointerUp={up}
      onDoubleClick={() => fit()}
      role="img"
      aria-label={`Knowledge graph: ${nodes.length} items, ${edges.filter((e) => e.kind !== "tree").length} connections`}
    >
      <g ref={layer}>
        {edges.map((e) => {
          const st = EDGE_STYLE[e.kind];
          const dim = neighbours && !(neighbours.has(e.source) && neighbours.has(e.target));
          const clickable = e.kind === "suggested" || e.kind === "linked";
          const register = (i: number) => (el: SVGLineElement | null) => {
            const list = edgeEls.current.get(e.key) ?? [];
            if (el) list[i] = el;
            edgeEls.current.set(e.key, list);
          };
          return (
            <g key={e.key} opacity={dim ? 0.12 : 1}>
              <line
                ref={register(0)}
                stroke={st.stroke}
                strokeWidth={(st.width + Math.log2(e.count)) * (selectedEdge === e.key ? 2 : 1)}
                strokeDasharray={st.dash}
                strokeOpacity={st.opacity}
              />
              {clickable && (
                <line
                  ref={register(1)}
                  stroke="transparent"
                  strokeWidth={12}
                  className="cursor-pointer"
                  onPointerDown={(ev) => ev.stopPropagation()}
                  onClick={() => onSelect?.({ type: "edge", edge: e })}
                >
                  <title>{e.reason ?? EDGE_STYLE[e.kind].label}</title>
                </line>
              )}
            </g>
          );
        })}
        {nodes.map((n) => {
          const color = colors.get(n.courseId) ?? COURSE_COLORS[0];
          const paint = nodePaint(n, color);
          const r = simNodes.current.get(n.key)?.r ?? radius(n, degree.get(n.key) ?? 0);
          const dim = neighbours && !neighbours.has(n.key);
          const isSelected = selected?.type === "node" && selected.node.key === n.key;
          return (
            <g
              key={n.key}
              ref={(el) => {
                if (el) nodeEls.current.set(n.key, el);
                else nodeEls.current.delete(n.key);
              }}
              opacity={dim ? 0.15 : 1}
              className="cursor-pointer"
              onPointerDown={(e) => down(e, n.key)}
              onPointerEnter={() => setHover(n.key)}
              onPointerLeave={() => setHover((h) => (h === n.key ? null : h))}
            >
              {(isSelected || n.key === focus) && <circle r={r + 4} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={2} />}
              <circle r={r} fill={paint.fill} fillOpacity={paint.fillOpacity} stroke={paint.stroke} strokeWidth={n.kind === "concept" ? 1.2 : 1.6} />
              {n.notes > 0 && n.kind !== "course" && <circle cx={r * 0.75} cy={-r * 0.75} r={2.4} fill="#C58A32" stroke="#FFFFFF" strokeWidth={0.8} />}
              {showLabel(n) && (
                <text
                  x={r + 4}
                  y={3.5}
                  className={n.kind === "course" ? "font-serif" : ""}
                  fontSize={n.kind === "course" ? 13 : n.kind === "topic" ? 11 : 10}
                  fontWeight={n.kind === "course" || n.key === focus ? 600 : 400}
                  fill={n.kind === "concept" ? "#6B6B67" : "#171717"}
                  stroke="#F7F6F2"
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  {short(n.label, n.kind === "course" ? 34 : 28)}
                </text>
              )}
              <title>{n.label}</title>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** The edge kinds present, as a small key. */
export function EdgeLegend({ kinds, className = "" }: { kinds: EdgeKind[]; className?: string }) {
  if (!kinds.length) return null;
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted ${className}`}>
      {kinds.map((k) => {
        const st = EDGE_STYLE[k];
        return (
          <span key={k} className="inline-flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden>
              <line x1="1" y1="3" x2="21" y2="3" stroke={st.stroke} strokeWidth={st.width} strokeDasharray={st.dash} strokeOpacity={st.opacity} />
            </svg>
            {st.label}
          </span>
        );
      })}
    </div>
  );
}

/** Course colours, in the order the courses are listed. */
export function courseColors(courses: { id: string }[]) {
  return new Map(courses.map((c, i) => [c.id, COURSE_COLORS[i % COURSE_COLORS.length]]));
}
