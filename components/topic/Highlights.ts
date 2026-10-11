"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Quote } from "@/lib/types";

// Passages the learner asked about or noted are underlined in the lesson, and
// clicking one opens its thread or note. Uses the CSS Custom Highlight API, so
// the rendered Markdown is never modified (React keeps owning that DOM).
// Browsers without the API simply show no underlines.

export interface Anchor {
  /** Unique per quote, e.g. "thread:th_1:0" or "note:n_1". */
  key: string;
  kind: "thread" | "note";
  id: string;
  quote: Quote;
}

const NAME = "np-quote";
const FLASH = "np-quote-flash";
const supported = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";
const MATH = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g;
/** How far apart two text pieces of a quote may be (a formula sits between them). */
const MAX_GAP = 240;

/** The lesson's visible text without whitespace, mapped back to DOM positions. */
function indexText(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest(".katex-mathml, svg, button, .np-cite") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  let flat = "";
  const pos: [Text, number][] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    for (let i = 0; i < t.data.length; i++) {
      if (/\s/.test(t.data[i])) continue;
      flat += t.data[i];
      pos.push([t, i]);
    }
  }
  return { flat, pos };
}

/** The whole rendered formula a text node belongs to, if any. */
function mathOf(n: Node) {
  const k = n.parentElement?.closest(".katex");
  return k ? (k.closest(".katex-display") ?? k) : null;
}

const squash = (s: string) => s.replace(/\s+/g, "");

/** The quote's plain-text pieces (formulas render as glyphs, so they're matched by position instead). */
const pieces = (text: string) =>
  text
    .replace(/…$/, "")
    .split(MATH)
    .map(squash)
    .filter(Boolean);

function find(index: ReturnType<typeof indexText>, quote: Quote): Range | null {
  const parts = pieces(quote.text);
  if (!parts.some((p) => p.length >= 3)) return null;
  // Start from the quote's paragraph when it can be found, so a phrase that
  // appears twice is underlined where it was selected.
  const lead = quote.context ? pieces(quote.context)[0]?.slice(0, 24) : undefined;
  const from = lead ? Math.max(0, index.flat.indexOf(lead)) : 0;

  for (const origin of from > 0 ? [from, 0] : [0]) {
    let start = index.flat.indexOf(parts[0], origin);
    while (start >= 0) {
      let end = start + parts[0].length;
      let ok = true;
      for (const p of parts.slice(1)) {
        const at = index.flat.indexOf(p, end);
        if (at < 0 || at - end > MAX_GAP) {
          ok = false;
          break;
        }
        end = at + p.length;
      }
      if (ok) {
        const range = document.createRange();
        const [sNode, sOff] = index.pos[start];
        const [eNode, eOff] = index.pos[end - 1];
        range.setStart(sNode, sOff);
        range.setEnd(eNode, eOff + 1);
        // A quote that starts or ends with a formula: take in the whole rendered formula.
        const text = quote.text.replace(/…$/, "").trim();
        const before = start > 0 ? mathOf(index.pos[start - 1][0]) : null;
        const after = end < index.pos.length ? mathOf(index.pos[end][0]) : null;
        if (text.startsWith("$") && before) range.setStartBefore(before);
        if (text.endsWith("$") && after) range.setEndAfter(after);
        return range;
      }
      start = index.flat.indexOf(parts[0], start + 1);
    }
  }
  return null;
}

/** The text position under the pointer. */
function caretAt(x: number, y: number): [Node, number] | null {
  const d = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
  if (d.caretPositionFromPoint) {
    const c = d.caretPositionFromPoint(x, y);
    return c ? [c.offsetNode, c.offset] : null;
  }
  const r = d.caretRangeFromPoint?.(x, y);
  return r ? [r.startContainer, r.startOffset] : null;
}

/**
 * Underlines `anchors` inside the lesson containers ([data-quote-source="lesson"])
 * under `root`. `version` changes whenever the lesson text does. Returns
 * `reveal(key)`, which scrolls to a passage and flashes it.
 */
export function useLessonHighlights(
  root: React.RefObject<HTMLElement | null>,
  anchors: Anchor[],
  version: string,
  onOpen: (anchor: Anchor) => void,
) {
  const ranges = useRef(new Map<string, Range>());
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  });

  const anchorKey = anchors.map((a) => `${a.key}=${a.quote.text}`).join("|");
  useEffect(() => {
    const el = root.current;
    if (!el || !supported()) return;
    const found = new Map<string, Range>();
    const containers = [...el.querySelectorAll('[data-quote-source="lesson"]')].map(indexText);
    for (const a of anchors) {
      if (a.quote.source !== "lesson") continue;
      for (const c of containers) {
        const r = find(c, a.quote);
        if (r) {
          found.set(a.key, r);
          break;
        }
      }
    }
    ranges.current = found;
    CSS.highlights.set(NAME, new Highlight(...found.values()));
    return () => {
      CSS.highlights.delete(NAME);
      ranges.current = new Map();
    };
    // anchorKey stands in for anchors (a new array on every render).
  }, [root, anchorKey, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Click an underline to open its thread or note; the pointer shows it's clickable.
  useEffect(() => {
    const el = root.current;
    if (!el || !supported()) return;
    const byKey = new Map(anchors.map((a) => [a.key, a]));
    const hit = (e: MouseEvent) => {
      if (!ranges.current.size) return null;
      const at = caretAt(e.clientX, e.clientY);
      if (!at) return null;
      let match: Anchor | null = null;
      for (const [key, r] of ranges.current) {
        try {
          // Later anchors win: the most recent question or note about a passage.
          if (r.isPointInRange(at[0], at[1])) match = byKey.get(key) ?? match;
        } catch {}
      }
      return match;
    };
    let frame = 0;
    const move = (e: MouseEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.cursor = hit(e) ? "pointer" : "";
      });
    };
    const click = (e: MouseEvent) => {
      if (!window.getSelection()?.isCollapsed) return; // the learner is selecting text
      const a = hit(e);
      if (a) open.current(a);
    };
    el.addEventListener("mousemove", move);
    el.addEventListener("click", click);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("mousemove", move);
      el.removeEventListener("click", click);
      el.style.cursor = "";
    };
    // version: the lesson element may mount after the anchors are known.
  }, [root, anchorKey, version]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Scrolls the lesson to a passage and flashes it. False when it isn't in the lesson. */
  const reveal = useCallback((key: string) => {
    const r = ranges.current.get(key);
    if (!r || !supported()) return false;
    (r.startContainer.parentElement ?? null)?.scrollIntoView({ block: "center", behavior: "smooth" });
    CSS.highlights.set(FLASH, new Highlight(r));
    setTimeout(() => CSS.highlights.delete(FLASH), 1600);
    return true;
  }, []);

  return reveal;
}
