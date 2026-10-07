"use client";

import { useEffect, useRef } from "react";
import { isComplete, isSkipped } from "@/lib/progress";
import type { Scope } from "@/lib/types";

/**
 * The scope list as a single-line editorial timeline (spec §4.4, §13.5):
 * completed = subtle green, current = dark and strong, upcoming = gray.
 * Collapses to "Scope 3 of 8" with a menu on narrow screens.
 */
export function ScopeTimeline({ scopes, index, onSelect }: { scopes: Scope[]; index: number; onSelect: (i: number) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [index]);

  return (
    <>
      <div className="mt-5 hidden md:block">
        <ol className="no-scrollbar -mx-1 flex items-stretch overflow-x-auto">
          {scopes.map((s, i) => {
            const done = isComplete(s);
            const skipped = isSkipped(s);
            const active = i === index;
            return (
              <li key={s.id} className="flex shrink-0 items-center">
                {i > 0 && (
                  <span
                    className={`h-px w-5 ${isComplete(scopes[i - 1]) ? "bg-success/50" : isSkipped(scopes[i - 1]) ? "bg-amber/50" : "bg-line"}`}
                    aria-hidden
                  />
                )}
                <button
                  ref={active ? current : undefined}
                  onClick={() => onSelect(i)}
                  aria-current={active ? "step" : undefined}
                  title={skipped ? `Skipped · ${s.brief}` : s.brief}
                  className={`flex max-w-[220px] items-baseline gap-1.5 rounded-[6px] px-1.5 py-1 text-[13px] leading-tight cursor-pointer ${
                    active ? "text-ink font-medium" : done ? "text-success hover:text-ink" : skipped ? "text-warning hover:text-ink" : "text-[#9a9892] hover:text-ink"
                  }`}
                >
                  <span className={`tabular-nums text-[11px] ${active ? "text-accent" : ""}`}>{done && !active ? "✓" : skipped && !active ? "↷" : i + 1}</span>
                  <span className={`truncate ${active ? "border-b border-accent pb-px" : ""}`}>{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="mt-4 md:hidden">
        <label className="sr-only" htmlFor="scope-select">
          Scope
        </label>
        <select
          id="scope-select"
          value={index}
          onChange={(e) => onSelect(Number(e.target.value))}
          className="h-9 w-full rounded-[6px] border border-line bg-surface px-2 text-[14px]"
        >
          {scopes.map((s, i) => (
            <option key={s.id} value={i}>
              Scope {i + 1} of {scopes.length} · {s.title}
              {isComplete(s) ? " ✓" : isSkipped(s) ? " (skipped)" : ""}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
