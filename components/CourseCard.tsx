"use client";

import Link from "next/link";
import { courseBreakdown, resumePoint } from "@/lib/progress";
import { LEVEL_NAME } from "@/lib/prompts";
import type { Course } from "@/lib/types";
import { LevelUpButton, levelUpState } from "./LevelUp";

/** A course as a card: status, learned vs skipped progress, and the next step as an obvious action. */
export function CourseCard({ course: c, onDelete }: { course: Course; onDelete: () => void }) {
  const { donePct, skippedPct } = courseBreakdown(c);
  const resume = resumePoint(c);
  const draft = c.status === "draft";
  const done = !draft && !resume;
  const href = draft ? `/course/${c.id}` : `/course/${c.id}/${(resume?.topic ?? c.topics[0])?.id}`;
  const status = draft ? "Draft" : done ? "Completed" : donePct + skippedPct > 0 ? "In progress" : "Not started";
  const canLevelUp = levelUpState(c) !== "none";

  return (
    <div className="group relative flex flex-col rounded-[10px] border border-line bg-surface p-5 transition-all hover:-translate-y-px hover:border-accent/40 hover:shadow-[0_8px_24px_rgba(23,23,23,0.06)]">
      <div className="flex items-center justify-between gap-3">
        <span
          className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] ${
            draft ? "bg-[#f4efe4] text-warning" : done ? "bg-accent-light text-success" : "bg-accent-light/60 text-accent"
          }`}
        >
          {status}
        </span>
        <span className="text-[12px] tabular-nums text-muted">
          {LEVEL_NAME[c.aptitude]} · {c.topics.length} {c.topics.length === 1 ? "topic" : "topics"}
        </span>
      </div>

      <Link href={href} className="mt-3 block after:absolute after:inset-0 after:content-['']">
        <h3 className="font-serif text-[22px] font-semibold leading-snug">{c.title}</h3>
      </Link>
      {c.tagline && <p className="mt-1 font-serif text-[14px] italic leading-snug text-muted">{c.tagline}</p>}

      <div className="mt-auto pt-5">
        {draft ? (
          <p className="text-[13px] text-ink/70">
            {c.basedOn ? `Built from your ${LEVEL_NAME[c.basedOn.aptitude]} course - review and start.` : "Your roadmap is ready to review and start."}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Progress</span>
              <span className="tabular-nums">
                {donePct}% learned
                {skippedPct > 0 && <span className="text-warning"> · {skippedPct}% skipped</span>}
              </span>
            </div>
            {/* Green = learned, amber = skipped: the whole picture, not just an unfinished bar. */}
            <div
              className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-line"
              role="img"
              aria-label={`${donePct}% learned, ${skippedPct}% skipped`}
            >
              <div className="h-full bg-accent transition-[width]" style={{ width: `${donePct}%` }} />
              <div className="h-full bg-amber transition-[width]" style={{ width: `${skippedPct}%` }} />
            </div>
            {resume && (
              <p className="mt-3 truncate text-[13px] text-ink/70">
                Next: <span className="text-ink">{resume.topic.title}</span>
                {resume.scope && <span className="text-muted"> · {resume.scope.title}</span>}
              </p>
            )}
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {canLevelUp ? (
            <LevelUpButton course={c} />
          ) : (
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-accent px-3 py-1.5 text-[13px] font-medium text-white">
              {draft ? "Review roadmap" : done ? "Revisit" : donePct + skippedPct > 0 ? "Continue" : "Start"} →
            </span>
          )}
          <button
            onClick={onDelete}
            className="relative z-10 text-[12px] text-muted opacity-0 transition-opacity hover:text-error group-hover:opacity-100 focus:opacity-100 cursor-pointer"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
