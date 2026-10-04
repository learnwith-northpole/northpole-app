"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

// A small callout pointing at the Review link when new recall cards come due.
// It shows only when the due count rises above what the learner has already
// acknowledged (kept in localStorage), closes with ×, and dismisses itself
// after a few seconds - the timer pauses while hovered.

const KEY = "np.review.seen";
const DURATION_MS = 8000;
const listeners = new Set<() => void>();

function readSeen(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function writeSeen(n: number) {
  try {
    localStorage.setItem(KEY, String(n));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

type Placement = { side: "right" | "below"; top: number; left: number };

/** The visible anchor: the sidebar's Review link on desktop, the menu button on mobile. */
function measure(): Placement | null {
  for (const el of document.querySelectorAll<HTMLElement>("[data-review-anchor]")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    return el.dataset.reviewAnchor === "sidebar"
      ? { side: "right", top: r.top + r.height / 2, left: r.right + 14 }
      : { side: "below", top: r.bottom + 10, left: Math.max(8, r.left - 4) };
  }
  return null;
}

export function ReviewNudge({ dueCount }: { dueCount?: number }) {
  const pathname = usePathname();
  // Server snapshot is Infinity so nothing renders until the browser has read storage.
  const seen = useSyncExternalStore(subscribe, readSeen, () => Infinity);
  const [place, setPlace] = useState<Placement | null>(null);

  const onReview = pathname === "/review";
  const visible = dueCount !== undefined && dueCount > seen && !onReview;

  // Lower the watermark after reviewing, so the next new card triggers the callout again.
  useEffect(() => {
    if (dueCount === undefined || seen === Infinity) return;
    if (dueCount < seen || (onReview && dueCount !== seen)) writeSeen(dueCount);
  }, [dueCount, seen, onReview]);

  useEffect(() => {
    if (!visible) return;
    const update = () => setPlace(measure());
    const raf = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
    };
  }, [visible]);

  if (!visible || !place) return null;
  const dismiss = () => writeSeen(dueCount);
  const right = place.side === "right";

  return (
    // Outer layer positions (and vertically centers beside the link); inner layer animates in.
    <div className={`fixed z-30 ${right ? "-translate-y-1/2" : ""}`} style={{ top: place.top, left: place.left }}>
      <div
        role="status"
        data-side={place.side}
        className="np-nudge group relative w-[256px] rounded-[8px] border border-line bg-surface shadow-[0_8px_28px_rgba(23,23,23,0.08)]"
      >
        {/* Pointer toward the anchor */}
        <span
          aria-hidden
          className={`absolute h-2.5 w-2.5 rotate-45 border-line bg-surface ${
            right ? "-left-[6px] top-1/2 -mt-[5px] border-b border-l" : "-top-[6px] left-4 border-l border-t"
          }`}
        />
        <div className="relative px-4 pb-3.5 pt-3">
          <button
            onClick={dismiss}
            aria-label="Dismiss"
            className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-[6px] text-[15px] leading-none text-muted hover:bg-[#efede7] hover:text-ink cursor-pointer"
          >
            ×
          </button>
          <div className="flex items-center gap-2 pr-6">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" aria-hidden />
            <span className="text-[13.5px] font-medium text-ink">
              {dueCount} {dueCount === 1 ? "card" : "cards"} ready for review
            </span>
          </div>
          <p className="mt-1 text-[12.5px] leading-snug text-muted">A quick recall now keeps it from fading.</p>
          <Link
            href="/review"
            onClick={dismiss}
            className="mt-2 inline-block text-[13px] font-medium text-accent hover:underline underline-offset-2"
          >
            Review now →
          </Link>
        </div>
        {/* Auto-dismiss timer: the bar's animation ending closes the callout; hover pauses it. */}
        <div className="h-[2px] overflow-hidden rounded-b-[8px] bg-line/60">
          <div
            className="np-nudge-timer h-full bg-amber/70 group-hover:[animation-play-state:paused]"
            style={{ animationDuration: `${DURATION_MS}ms` }}
            onAnimationEnd={dismiss}
          />
        </div>
      </div>
    </div>
  );
}
