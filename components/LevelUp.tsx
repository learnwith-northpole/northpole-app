"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { api, coursePath } from "@/lib/client";
import { courseFinished } from "@/lib/progress";
import type { Aptitude, Course } from "@/lib/types";

const NEXT_LEVEL: Partial<Record<Aptitude, string>> = { beginner: "Intermediate", intermediate: "Advanced" };

/** Whether a course can level up, or already has (then it links to that course). */
export function levelUpState(c: Course): "available" | "created" | "none" {
  if (c.nextCourseId) return "created";
  return courseFinished(c) && NEXT_LEVEL[c.aptitude] ? "available" : "none";
}

/**
 * "Level up to Intermediate/Advanced": NorthPole curates the next-level course
 * from what was learned here and opens it as an editable draft roadmap.
 */
export function LevelUpButton({ course, compact = false, className = "" }: { course: Course; compact?: boolean; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = levelUpState(course);
  const level = NEXT_LEVEL[course.aptitude];
  if (state === "none" || !level) return null;

  const base = `relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[6px] font-medium cursor-pointer ${
    compact ? "px-2.5 py-1 text-[12.5px]" : "px-3 py-1.5 text-[13px]"
  }`;

  if (state === "created") {
    return (
      <Link href={`/course/${course.nextCourseId}`} className={`${base} border border-accent/30 bg-accent-light/60 text-accent hover:bg-accent-light ${className}`}>
        Open {level} course →
      </Link>
    );
  }

  async function levelUp() {
    setBusy(true);
    setError(null);
    track("course_level_up", { from: course.aptitude });
    try {
      const { course: next } = await api<{ course: Course }>(`${coursePath(course.id)}/level-up`, { method: "POST" });
      router.push(`/course/${next.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <span className={`inline-flex flex-col items-start gap-1 ${className}`}>
      <button type="button" onClick={levelUp} disabled={busy} className={`${base} bg-amber text-white hover:bg-[#b07a2a] disabled:opacity-70`}>
        {busy ? `Curating your ${level} course…` : `Level up to ${level} →`}
      </button>
      {error && <span className="relative z-10 text-[12px] text-error">{error}</span>}
    </span>
  );
}
