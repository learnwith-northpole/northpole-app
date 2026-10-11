"use client";

import { useEffect, useRef, useState } from "react";
import { CONTEXT_MAX, QUOTE_MAX } from "@/lib/quote";
import type { Quote } from "@/lib/types";
import { Markdown } from "../Markdown";

// Select text in the lesson, an answer or a note → "Ask" or "Note". The
// passage travels with the question (so the answer is about exactly that) or
// is saved with the note. Only elements marked data-quote-source can be quoted.

export type QuoteMode = "ask" | "note";

const SOURCE_ATTR = "data-quote-source";
const BLOCKS = "p, li, blockquote, td, th, h1, h2, h3, h4, .katex-display";

const elementOf = (n: Node) => (n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement);

/** The outermost KaTeX element around a node, so formulas are never cut in half. */
function mathAround(n: Node) {
  const k = elementOf(n)?.closest(".katex");
  return k ? (k.closest(".katex-display") ?? k) : null;
}

/** Plain text of rendered Markdown: formulas back to their LaTeX source, citation chips and diagrams dropped. */
function plainText(node: Node) {
  const root = document.createElement("div");
  root.append(node);
  const tex = (k: Element) => k.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
  root.querySelectorAll(".katex-display").forEach((k) => {
    const t = tex(k);
    k.replaceWith(t ? ` $$${t}$$ ` : "");
  });
  root.querySelectorAll(".katex").forEach((k) => {
    const t = tex(k);
    k.replaceWith(t ? `$${t}$` : "");
  });
  root.querySelectorAll(".np-cite, svg, button").forEach((e) => e.remove());
  // Separate block elements so words from adjacent paragraphs don't run together.
  root.querySelectorAll("p, li, h1, h2, h3, h4, td, th, br").forEach((e) => e.append(" "));
  return (root.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Up to CONTEXT_MAX characters of the paragraph, centred on the quote when the paragraph is long. */
function around(paragraph: string, quote: string) {
  if (paragraph.length <= CONTEXT_MAX) return paragraph;
  const at = Math.max(0, paragraph.indexOf(quote.slice(0, 40)));
  const start = Math.max(0, Math.min(at - (CONTEXT_MAX - quote.length) / 2, paragraph.length - CONTEXT_MAX));
  return `${start > 0 ? "…" : ""}${paragraph.slice(start, start + CONTEXT_MAX).trim()}…`;
}

/** The current selection as a Quote, when it lies within one quotable element. */
function readSelection(): { quote: Quote; rect: DOMRect; trimmed: boolean } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const container = elementOf(range.commonAncestorContainer)?.closest(`[${SOURCE_ATTR}]`);
  if (!container) return null;

  const r = range.cloneRange();
  const startMath = mathAround(r.startContainer);
  const endMath = mathAround(r.endContainer);
  if (startMath) r.setStartBefore(startMath);
  if (endMath) r.setEndAfter(endMath);

  let text = plainText(r.cloneContents());
  if (text.length < 2) return null;
  const trimmed = text.length > QUOTE_MAX;
  if (trimmed) text = `${text.slice(0, QUOTE_MAX - 1).trimEnd()}…`;

  const block = elementOf(range.commonAncestorContainer)?.closest(BLOCKS);
  const paragraph = block && container.contains(block) ? plainText(block.cloneNode(true)) : "";
  const context = paragraph && paragraph !== text ? around(paragraph, text) : undefined;

  const source = container.getAttribute(SOURCE_ATTR) as Quote["source"];
  return { quote: { text, source, ...(context ? { context } : {}) }, rect: range.getBoundingClientRect(), trimmed };
}

/**
 * Floating "Ask / Note" toolbar for selected text. Above the selection with a
 * mouse; docked to the bottom of the screen on touch devices, where the
 * system's own copy menu sits next to the selection.
 */
export function SelectionToolbar({ onPick }: { onPick: (quote: Quote, mode: QuoteMode, trimmed: boolean) => void }) {
  const [state, setState] = useState<{ quote: Quote; rect: DOMRect; trimmed: boolean; touch: boolean } | null>(null);
  const pointerDown = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      if (pointerDown.current) return setState(null);
      const s = readSelection();
      setState(s ? { ...s, touch: window.matchMedia("(pointer: coarse)").matches } : null);
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(update, 120);
    };
    const down = (e: PointerEvent) => {
      // Clicking the toolbar itself must not dismiss it.
      if ((e.target as Element | null)?.closest?.("[data-selection-toolbar]")) return;
      pointerDown.current = true;
      setState(null);
    };
    const up = () => {
      pointerDown.current = false;
      later();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setState(null);
    };
    // Keep the toolbar attached to the selection while the lesson scrolls.
    const reposition = () => setState((s) => (s ? (readSelection() ? { ...s, rect: window.getSelection()!.getRangeAt(0).getBoundingClientRect() } : null) : s));

    document.addEventListener("selectionchange", later);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerup", up);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, []);

  if (!state) return null;

  function pick(mode: QuoteMode) {
    if (!state) return;
    onPick(state.quote, mode, state.trimmed);
    window.getSelection()?.removeAllRanges();
    setState(null);
  }

  const { rect, touch } = state;
  const WIDTH = 168;
  const above = rect.top > 56;
  const style: React.CSSProperties = touch
    ? { left: 0, right: 0, bottom: 76, width: "fit-content", marginInline: "auto" }
    : {
        left: Math.min(Math.max(8, rect.left + rect.width / 2 - WIDTH / 2), window.innerWidth - WIDTH - 8),
        top: above ? rect.top - 46 : rect.bottom + 8,
      };

  return (
    <div
      data-selection-toolbar
      role="toolbar"
      aria-label="Selected text"
      style={style}
      // Keep the selection while a button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      className="np-nudge fixed z-50 flex items-center gap-0.5 rounded-[8px] border border-white/10 bg-[#171717] p-1 text-[13px] font-medium text-white shadow-[0_8px_24px_rgba(23,23,23,0.22)]"
      // Eases in vertically (the nudge animation's "below" variant).
      data-side="below"
    >
      <button type="button" onClick={() => pick("ask")} className="flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 hover:bg-white/10 cursor-pointer">
        <AskIcon />
        Ask
      </button>
      <span className="h-4 w-px bg-white/15" aria-hidden />
      <button type="button" onClick={() => pick("note")} className="flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 hover:bg-white/10 cursor-pointer">
        <NoteIcon />
        Note
      </button>
    </div>
  );
}

export function AskIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" />
    </svg>
  );
}

export function NoteIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 4h10l4 4v12H5Z" />
      <path d="M9 12h6M9 16h4" />
    </svg>
  );
}

const FROM: Record<Quote["source"], string> = { lesson: "From the lesson", answer: "From an answer", note: "From your note" };

/** A quoted passage: in the composer (removable) or above a sent question or note. */
export function QuoteBlock({
  quote,
  onRemove,
  trimmed,
  onShow,
}: {
  quote: Quote;
  onRemove?: () => void;
  trimmed?: boolean;
  /** Scroll the lesson to this passage (shown for lesson quotes). */
  onShow?: () => void;
}) {
  return (
    <div className={`border-l-2 border-amber pl-2.5 ${onRemove ? "mb-2 rounded-r-[6px] bg-[#faf6ee] py-1.5 pr-1.5" : "mb-1.5"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-warning">
          {onShow && quote.source === "lesson" ? (
            <button type="button" onClick={onShow} title="Show this passage in the lesson" className="uppercase tracking-[0.08em] hover:underline underline-offset-2 cursor-pointer">
              {FROM[quote.source]} ↖
            </button>
          ) : (
            FROM[quote.source]
          )}
          {trimmed && <span className="normal-case tracking-normal text-muted"> · trimmed to {QUOTE_MAX} characters</span>}
        </span>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Remove quote"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[13px] leading-none text-muted hover:bg-[#efe6d4] hover:text-ink cursor-pointer"
          >
            ×
          </button>
        )}
      </div>
      <div className={`text-ink/75 ${onRemove ? "line-clamp-3" : ""}`}>
        <Markdown text={quote.text} className="prose-sm-np !text-[13px] !leading-snug" />
      </div>
    </div>
  );
}
