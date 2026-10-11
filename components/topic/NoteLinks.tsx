"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { notebookHref } from "@/lib/noteLinks";
import type { NoteLink } from "@/lib/types";
import { HashIcon, loadOutline, type OutlineCourse } from "./Mentions";

/** The learner's course outline, for checking that link targets still exist. */
function useOutline() {
  const [outline, setOutline] = useState<OutlineCourse[] | null>(null);
  useEffect(() => {
    let live = true;
    loadOutline().then(
      (o) => live && setOutline(o),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return outline;
}

function exists(outline: OutlineCourse[], l: NoteLink) {
  const c = outline.find((c) => c.id === l.courseId);
  const t = l.topicId ? c?.topics.find((t) => t.id === l.topicId) : undefined;
  if (!c || (l.topicId && !t)) return false;
  return !l.scopeId || !!t?.scopes.some((s) => s.id === l.scopeId);
}

/** A link inside a note: opens the target's notebook section. Faded if the target was deleted. */
export function NoteLinkChip({ link }: { link: NoteLink }) {
  const outline = useOutline();
  const missing = !!outline && !exists(outline, link);
  // Inline (not a box), so long labels wrap with the sentence; !no-underline beats the prose link style.
  const chip = "mx-px rounded-[4px] px-1 py-px text-[0.92em] font-medium !no-underline [box-decoration-break:clone] [-webkit-box-decoration-break:clone]";
  if (missing)
    return (
      <span className={`${chip} bg-[#efede7] text-muted line-through`} title="This was deleted from your courses">
        #{link.label}
      </span>
    );
  return (
    <Link href={notebookHref(link)} className={`${chip} bg-accent-light/70 !text-accent hover:bg-accent-light print:bg-transparent`} title={`Open notes: ${link.label}`}>
      <span className="mr-0.5 inline-block align-[-1px] print:hidden">
        <HashIcon size={10} />
      </span>
      {link.label}
    </Link>
  );
}
