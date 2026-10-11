"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { resumePoint, topicState } from "@/lib/progress";
import { rememberPlace } from "@/lib/lastPlace";
import { createClient } from "@/lib/supabase/browser";
import type { Course } from "@/lib/types";
import { LevelUpButton, levelUpState } from "./LevelUp";
import { ReviewNudge } from "./ReviewNudge";
import { StatusBanner, Wordmark } from "./ui";
import { identify, resetAnalytics, track } from "@/lib/analytics";

/** Thin persistent sidebar (spec §4.3, §13.5); becomes a drawer on narrow screens. */
export function AppShell({
  course,
  activeTopicId,
  dueCount,
  children,
}: {
  course?: Course | null;
  activeTopicId?: string;
  dueCount?: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const placeLabel =
    course?.topics.find((t) => t.id === activeTopicId)?.title ??
    ({ "/": "Dashboard", "/notebooks": "Notebooks", "/map": "Knowledge map" } as Record<string, string>)[pathname] ??
    course?.title;

  // Remember where the learner is, so Review and the notebook can send them back here.
  useEffect(() => {
    // Review and the notebook offer "← Back", so they don't count as places to go back to.
    if (pathname === "/review" || pathname.endsWith("/notebook") || !placeLabel) return;
    rememberPlace({ href: pathname + window.location.search, label: placeLabel });
  }, [pathname, placeLabel]);

  const sidebar = <Sidebar course={course} activeTopicId={activeTopicId} dueCount={dueCount} />;

  return (
    <div className="flex h-dvh flex-col print:block print:h-auto">
      <div className="print:hidden">
        <StatusBanner />
      </div>
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 md:hidden print:hidden">
        <button
          onClick={() => setOpen(true)}
          data-review-anchor="menu"
          className="-ml-1 p-1 text-muted hover:text-ink cursor-pointer"
          aria-label="Open navigation"
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
            <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        <Wordmark />
      </div>
      <div className="flex min-h-0 flex-1 print:block">
        <aside className="hidden w-60 shrink-0 border-r border-line md:flex md:flex-col print:hidden">{sidebar}</aside>
        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-ink/20" onClick={() => setOpen(false)} />
            <aside
              className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-line bg-bg"
              onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
            >
              {sidebar}
            </aside>
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
      <ReviewNudge dueCount={dueCount} />
    </div>
  );
}

function NotebookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M9 3v18M12 8h3M12 12h3" />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="m14.5 7.5 3 3" />
    </svg>
  );
}

const noteCount = (course: Course) => course.topics.reduce((n, t) => n + (t.scopes ?? []).reduce((m, s) => m + (s.notes?.length ?? 0), 0), 0);

function Sidebar({ course, activeTopicId, dueCount }: { course?: Course | null; activeTopicId?: string; dueCount?: number }) {
  const pathname = usePathname();
  const resume = course ? resumePoint(course) : null;
  const navItem = (href: string, label: string, extra?: React.ReactNode, anchor?: string, also?: (path: string) => boolean) => {
    const active = pathname === href || !!also?.(pathname);
    return (
      <Link
        href={href}
        data-review-anchor={anchor}
        className={`flex items-center justify-between rounded-[6px] px-2 py-1.5 text-sm ${active ? "text-accent font-medium" : "text-muted hover:text-ink"}`}
      >
        {label}
        {extra}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-3 py-4">
      <div className="hidden px-2 pb-5 md:block">
        <Wordmark />
      </div>
      <nav className="flex flex-col">
        {navItem("/", "Dashboard")}
        {navItem(
          "/review",
          "Review",
          dueCount ? <span className="text-[12px] font-medium tabular-nums text-amber">{dueCount} due</span> : null,
          "sidebar",
        )}
        {navItem("/notebooks", "Notebooks", null, undefined, (p) => p.endsWith("/notebook"))}
        {navItem("/map", "Knowledge map")}
      </nav>

      {course && (
        <div className="mt-7">
          <div className="px-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{course.title}</div>
          <ol className="mt-2 flex flex-col">
            {course.topics.map((t, i) => {
              const state = topicState(t);
              const active = t.id === activeTopicId;
              const current = resume?.topic.id === t.id;
              return (
                <li key={t.id}>
                  <Link
                    href={course.status === "active" ? `/course/${course.id}/${t.id}` : `/course/${course.id}`}
                    className={`group relative flex items-baseline gap-2.5 rounded-[6px] py-1.5 pl-2 pr-2 text-[13.5px] leading-snug ${
                      active ? "bg-accent-light/60 text-accent font-medium" : current ? "text-ink font-medium" : state === "done" || state === "skipped" ? "text-muted" : "text-[#8d8c86] hover:text-ink"
                    }`}
                  >
                    <span className="w-3.5 shrink-0 text-center text-[11px]" aria-hidden>
                      {state === "done" ? (
                        <span className="text-success">✓</span>
                      ) : state === "skipped" ? (
                        <span className="text-warning" title="Finished, with some concepts skipped">
                          ↷
                        </span>
                      ) : current ? (
                        "→"
                      ) : (
                        <span className="text-[#b9b7b0]">○</span>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="mr-1.5 tabular-nums text-[11px] opacity-60">{String(i + 1).padStart(2, "0")}</span>
                      {t.title}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {course.status === "active" && (
            <div className="mt-3 flex items-center gap-1 px-1 text-[12.5px]">
              <Link
                href={`/course/${course.id}/notebook`}
                title="Notebook"
                aria-label={`Notebook${noteCount(course) ? `, ${noteCount(course)} notes` : ""}`}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 hover:bg-[#efede7] ${
                  pathname === `/course/${course.id}/notebook` ? "text-accent" : "text-muted hover:text-ink"
                }`}
              >
                <NotebookIcon />
                {noteCount(course) > 0 && <span className="font-medium tabular-nums">{noteCount(course)}</span>}
              </Link>
              <Link
                href={`/course/${course.id}/edit`}
                title="Edit roadmap"
                aria-label="Edit roadmap"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-[#efede7] hover:text-ink"
              >
                <PenIcon />
              </Link>
            </div>
          )}
          {levelUpState(course) !== "none" && (
            <div className="mx-1 mt-4 rounded-[8px] border border-amber/30 bg-[#f4efe4] px-3 py-2.5">
              <div className="text-[12.5px] font-medium text-ink">Course complete</div>
              <p className="mt-0.5 text-[12px] leading-snug text-muted">Go deeper without starting over - built from what you learned here.</p>
              <LevelUpButton course={course} compact className="mt-2" />
            </div>
          )}
        </div>
      )}

      <Account />
    </div>
  );
}

/** Signed-in account and sign out, pinned to the bottom of the sidebar. */
function Account() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        setEmail(data.user?.email ?? null);
        // Analytics: count people, not browsers (account ID only, never the email).
        if (data.user) identify(data.user.id, { signed_up_at: data.user.created_at });
      });
  }, []);

  async function signOut() {
    track("signed_out");
    resetAnalytics();
    await createClient().auth.signOut();
    // Full page load on purpose: drops all client state tied to the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  }

  if (!email) return null;
  return (
    <div className="mt-auto border-t border-line px-2 pt-3">
      <div className="truncate text-[12.5px] text-muted" title={email}>
        {email}
      </div>
      <button onClick={signOut} className="mt-1 text-[12.5px] text-muted hover:text-ink cursor-pointer">
        Sign out
      </button>
    </div>
  );
}
