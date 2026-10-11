"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { MAX_NOTE_LINKS, linkKey, linkToken, linksInText } from "@/lib/noteLinks";
import type { NoteLink, Ref } from "@/lib/types";

// "#" references in the composer: point a question at a concept, a topic or a
// whole course - in this course or another one - so the answer can connect
// them. "@" does something (@polaroid); "#" refers to something.

export const MAX_REFS = 3;

export interface OutlineCourse {
  id: string;
  title: string;
  topics: { id: string; title: string; scopes: { id: string; title: string }[] }[];
}

let outlineCache: Promise<OutlineCourse[]> | null = null;
/** Titles of all the learner's courses, fetched once per page load (and again after a failure). */
export function loadOutline() {
  outlineCache ??= api<{ courses: OutlineCourse[] }>("/api/outline").then(
    (r) => r.courses,
    (e) => {
      outlineCache = null;
      throw e;
    },
  );
  return outlineCache;
}

export const refKey = (r: Pick<Ref, "courseId" | "topicId" | "scopeId">) => [r.courseId, r.topicId ?? "", r.scopeId ?? ""].join("/");

interface Item {
  ref: Ref;
  kind: "concept" | "topic" | "course";
  title: string;
  /** Where it sits, e.g. "Wave Optics" or "Photonics › Wave Optics". */
  where: string;
  children: number;
  group: string;
}

interface Here {
  courseId: string;
  topicId: string;
  scopeId: string;
}

function itemsFor(courses: OutlineCourse[], here: Here) {
  const all: Item[] = [];
  for (const c of courses) {
    const same = c.id === here.courseId;
    all.push({ ref: { courseId: c.id, path: [c.title] }, kind: "course", title: c.title, where: same ? "This course" : "Course", children: c.topics.length, group: "Other courses" });
    for (const t of c.topics) {
      all.push({
        ref: { courseId: c.id, topicId: t.id, path: [c.title, t.title] },
        kind: "topic",
        title: t.title,
        where: same ? "Topic" : c.title,
        children: t.scopes.length,
        group: same ? (t.id === here.topicId ? "This topic" : "Topics in this course") : c.title,
      });
      for (const s of t.scopes) {
        if (s.id === here.scopeId) continue;
        all.push({
          ref: { courseId: c.id, topicId: t.id, scopeId: s.id, path: [c.title, t.title, s.title] },
          kind: "concept",
          title: s.title,
          where: same ? t.title : `${c.title} › ${t.title}`,
          children: 0,
          group: same && t.id === here.topicId ? "Concepts in this topic" : same ? t.title : c.title,
        });
      }
    }
  }
  return all;
}

/** Ranks search hits: title start, then word start, then anywhere; nearer to here first. */
function search(all: Item[], query: string, here: Here) {
  const q = query.trim().toLowerCase();
  const near = (i: Item) => (i.ref.courseId !== here.courseId ? 2 : i.ref.topicId === here.topicId ? 0 : 1);
  return all
    .map((i) => {
      const t = i.title.toLowerCase();
      const score = t.startsWith(q) ? 0 : t.split(/[\s\-(/]+/).some((w) => w.startsWith(q)) ? 1 : t.includes(q) ? 2 : -1;
      return { i, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score || near(a.i) - near(b.i))
    .slice(0, 8)
    .map((x) => x.i);
}

/** What to list with no query: this topic's concepts, this course's topics, other courses - or one level inside. */
function browse(all: Item[], level: Ref | null, here: Here) {
  if (!level) {
    const concepts = all.filter((i) => i.kind === "concept" && i.ref.courseId === here.courseId && i.ref.topicId === here.topicId);
    const topics = all.filter((i) => i.kind === "topic" && i.ref.courseId === here.courseId);
    const courses = all.filter((i) => i.kind === "course" && i.ref.courseId !== here.courseId);
    return [...concepts, ...topics, ...courses];
  }
  if (!level.topicId) return all.filter((i) => i.kind === "topic" && i.ref.courseId === level.courseId).map((i) => ({ ...i, group: level.path[0] }));
  return all
    .filter((i) => i.kind === "concept" && i.ref.topicId === level.topicId)
    .map((i) => ({ ...i, group: level.path.at(-1) ?? "" }));
}

const TOKEN = /(?:^|\s)#([^\n#@]{0,40})$/;

/**
 * "#" picker state for a text box. Typing "#" (at the start or after a space)
 * opens it; typing filters across all courses; → opens a course or topic,
 * ← goes back; Enter or Tab picks - a course, a topic or one concept.
 *  - "refs" (questions): the "#query" becomes the title and the pick a chip.
 *  - "links" (notes): the "#query" becomes an inline "#[label]" link.
 */
export function useMentions({
  value,
  setValue,
  input,
  here,
  enabled,
  mode = "refs",
  initialLinks,
}: {
  value: string;
  setValue: (v: string) => void;
  input: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  here: Here;
  enabled: boolean;
  mode?: "refs" | "links";
  initialLinks?: NoteLink[];
}) {
  const [refs, setRefs] = useState<Ref[]>([]);
  const [links, setLinks] = useState<NoteLink[]>(initialLinks ?? []);
  const liveLinks = linksInText(value, links);
  const [caret, setCaret] = useState(0);
  const [level, setLevel] = useState<Ref | null>(null);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [outline, setOutline] = useState<OutlineCourse[] | null>(null);
  const [failed, setFailed] = useState(false);

  const match = enabled ? value.slice(0, caret).match(TOKEN) : null;
  const query = match ? match[1] : "";
  const tokenStart = match ? caret - query.length - 1 : -1;
  const open = !!match && dismissedAt !== tokenStart && !(query.endsWith(" ") && query.trim().split(" ").length > 4);

  useEffect(() => {
    if (!open || outline) return;
    let live = true;
    loadOutline().then(
      (o) => live && setOutline(o),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [open, outline]);

  const all = useMemo(() => (outline ? itemsFor(outline, here) : []), [outline, here]);
  const taken = new Set(mode === "links" ? liveLinks.map(linkKey) : refs.map(refKey));
  const full = mode === "links" ? liveLinks.length >= MAX_NOTE_LINKS : refs.length >= MAX_REFS;
  const items = (query.trim() && !level ? search(all, query, here) : browse(all, level, here)).filter((i) => !taken.has(refKey(i.ref)));
  const index = Math.min(active, Math.max(0, items.length - 1));

  /** Call from the box's onChange/onSelect so the picker knows where the caret is. */
  function track(el: HTMLTextAreaElement | HTMLInputElement) {
    setCaret(el.selectionStart ?? el.value.length);
    setActive(0);
  }

  function pick(item: Item) {
    if (full) return;
    const label = refLabel(item.ref, here.courseId);
    // Questions: "#dou" becomes the picked title, so it still reads naturally; the chip carries the link.
    // Notes: it becomes an inline link that stays in the text.
    const insert = mode === "links" ? `${linkToken(label)} ` : `${item.title} `;
    const next = value.slice(0, tokenStart) + insert + value.slice(caret).replace(/^ /, "");
    const at = tokenStart + insert.length;
    if (mode === "links") {
      const { courseId, topicId, scopeId } = item.ref;
      const link: NoteLink = { label: linkToken(label).slice(2, -1), courseId, ...(topicId ? { topicId } : {}), ...(scopeId ? { scopeId } : {}) };
      setLinks((l) => [...l.filter((x) => x.label !== link.label), link]);
    } else setRefs((r) => [...r, item.ref]);
    setValue(next);
    setLevel(null);
    setActive(0);
    requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(at, at);
      setCaret(at);
    });
  }

  /** Returns true when the key was handled by the picker. */
  function onKeyDown(e: React.KeyboardEvent): boolean {
    if (!open) return false;
    const item = items[index];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) setActive((index + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      return true;
    }
    if (e.key === "ArrowRight" && item?.children && item.kind !== "concept") {
      e.preventDefault();
      setLevel(item.ref);
      setActive(0);
      return true;
    }
    if (e.key === "ArrowLeft" && level) {
      e.preventDefault();
      setLevel(level.topicId && level.courseId !== here.courseId ? { courseId: level.courseId, path: [level.path[0]] } : null);
      setActive(0);
      return true;
    }
    if ((e.key === "Enter" || e.key === "Tab") && item) {
      e.preventDefault();
      pick(item);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setDismissedAt(tokenStart);
      setLevel(null);
      return true;
    }
    return false;
  }

  return {
    refs,
    setRefs,
    /** Notes: the links still present in the text, ready to save. */
    links: liveLinks,
    setLinks,
    remove: (key: string) => setRefs((r) => r.filter((x) => refKey(x) !== key)),
    track,
    onKeyDown,
    menu: open
      ? {
          items,
          index,
          level,
          loading: !outline && !failed,
          failed,
          full,
          max: mode === "links" ? MAX_NOTE_LINKS : MAX_REFS,
          mode,
          query,
          pick,
          drill: (i: Item) => {
            setLevel(i.ref);
            setActive(0);
            input.current?.focus();
          },
          back: () => {
            setLevel(null);
            input.current?.focus();
          },
          hover: setActive,
        }
      : null,
  };
}

export type MentionMenuState = NonNullable<ReturnType<typeof useMentions>["menu"]>;

export function HashIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18" />
    </svg>
  );
}

const KIND: Record<Item["kind"], string> = { concept: "Concept", topic: "Topic", course: "Course" };

/** The "#" suggestion list, above the composer. */
export function MentionMenu({ menu }: { menu: MentionMenuState }) {
  let lastGroup = "";
  return (
    <div
      role="listbox"
      aria-label="Reference a concept, topic or course"
      className="np-nudge mb-2 overflow-hidden rounded-[8px] border border-line bg-surface shadow-[0_8px_24px_rgba(23,23,23,0.08)]"
      data-side="below"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5 text-[11px] text-muted">
        {menu.level ? (
          <button type="button" onClick={menu.back} className="flex min-w-0 items-center gap-1 hover:text-ink cursor-pointer">
            ← <span className="truncate">{menu.level.path.join(" › ")}</span>
          </button>
        ) : (
          <span>
            {menu.query.trim()
              ? `Matching “${menu.query.trim()}”`
              : menu.mode === "links"
                ? "Link a course, topic or concept"
                : "Reference something you're learning"}
          </span>
        )}
        <span className="shrink-0">↵ pick · → open</span>
      </div>
      <div className="max-h-[260px] overflow-y-auto py-1">
        {menu.full && (
          <div className="px-3 py-2 text-[12.5px] text-muted">
            Up to {menu.max} {menu.mode === "links" ? "links per note" : "references per question"}.
          </div>
        )}
        {!menu.full && menu.loading && <div className="px-3 py-2 text-[12.5px] text-muted">Loading your courses…</div>}
        {!menu.full && menu.failed && <div className="px-3 py-2 text-[12.5px] text-error">Couldn&apos;t load your courses.</div>}
        {!menu.full && !menu.loading && !menu.failed && menu.items.length === 0 && (
          <div className="px-3 py-2 text-[12.5px] text-muted">{menu.query.trim() ? "Nothing matches - keep typing, or press Esc." : "Nothing to reference yet."}</div>
        )}
        {!menu.full &&
          menu.items.map((item, i) => {
            const header = !menu.query.trim() && item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={refKey(item.ref)}>
                {header && <div className="px-3 pb-0.5 pt-2 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">{header}</div>}
                <div
                  role="option"
                  aria-selected={i === menu.index}
                  onMouseEnter={() => menu.hover(i)}
                  className={`flex items-center gap-2 px-3 py-1.5 ${i === menu.index ? "bg-accent-light/50" : ""}`}
                >
                  <button type="button" onClick={() => menu.pick(item)} className="flex min-w-0 flex-1 items-baseline gap-2 text-left cursor-pointer">
                    <span className="max-w-[70%] shrink-0 truncate text-[13.5px] text-ink">{item.title}</span>
                    <span className="min-w-0 truncate text-[11px] text-muted">{menu.query.trim() && item.kind !== "course" ? `${KIND[item.kind]} · ${item.where}` : KIND[item.kind]}</span>
                  </button>
                  {item.kind !== "concept" && item.children > 0 && (
                    <button
                      type="button"
                      onClick={() => menu.drill(item)}
                      aria-label={`Open ${item.title}`}
                      className="shrink-0 rounded-[4px] px-1.5 text-[13px] text-muted hover:bg-[#efede7] hover:text-ink cursor-pointer"
                    >
                      ›
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}

/** How a reference reads in this course: other courses keep their name. */
export const refLabel = (r: Ref, courseId: string) => (r.courseId === courseId ? r.path.slice(1) : r.path).join(" › ") || r.path[0];

export const refHref = (r: Ref) =>
  r.topicId ? `/course/${r.courseId}/${r.topicId}${r.scopeId ? `?scope=${r.scopeId}` : ""}` : `/course/${r.courseId}`;

/** References as chips: removable in the composer, links once sent. */
export function RefChips({ refs, courseId, onRemove, className = "" }: { refs: Ref[]; courseId: string; onRemove?: (key: string) => void; className?: string }) {
  if (!refs.length) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {refs.map((r) => {
        const label = refLabel(r, courseId);
        const other = r.courseId !== courseId;
        const chip = `inline-flex max-w-full items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[12px] font-medium ${other ? "bg-[#f4efe4] text-warning" : "bg-accent-light/70 text-accent"}`;
        return onRemove ? (
          <span key={refKey(r)} className={chip} title={r.path.join(" › ")}>
            <HashIcon size={11} />
            <span className="truncate">{label}</span>
            <button
              type="button"
              onClick={() => onRemove(refKey(r))}
              aria-label={`Remove reference to ${label}`}
              className="ml-0.5 leading-none opacity-60 hover:opacity-100 cursor-pointer"
            >
              ×
            </button>
          </span>
        ) : (
          <Link key={refKey(r)} href={refHref(r)} className={`${chip} hover:underline underline-offset-2`} title={`Open ${r.path.join(" › ")}`}>
            <HashIcon size={11} />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </div>
  );
}
