"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { resumePoint, topicState } from "@/lib/progress";
import { rememberPlace } from "@/lib/lastPlace";
import { createClient } from "@/lib/supabase/browser";
import type { Course } from "@/lib/types";
import { ReviewNudge } from "./ReviewNudge";
import { StatusBanner, Wordmark } from "./ui";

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
  const placeLabel = course?.topics.find((t) => t.id === activeTopicId)?.title ?? (pathname === "/" ? "Dashboard" : course?.title);

  // Remember where the learner is, so Review can send them back here.
  useEffect(() => {
    if (pathname === "/review" || !placeLabel) return;
    rememberPlace({ href: pathname + window.location.search, label: placeLabel });
  }, [pathname, placeLabel]);

  const sidebar = <Sidebar course={course} activeTopicId={activeTopicId} dueCount={dueCount} />;

  return (
    <div className="flex h-dvh flex-col">
      <StatusBanner />
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 md:hidden">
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
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-line md:flex md:flex-col">{sidebar}</aside>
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

function Sidebar({ course, activeTopicId, dueCount }: { course?: Course | null; activeTopicId?: string; dueCount?: number }) {
  const pathname = usePathname();
  const resume = course ? resumePoint(course) : null;
  const navItem = (href: string, label: string, extra?: React.ReactNode, anchor?: string) => {
    const active = pathname === href;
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
                      active ? "bg-accent-light/60 text-accent font-medium" : current ? "text-ink font-medium" : state === "done" ? "text-muted" : "text-[#8d8c86] hover:text-ink"
                    }`}
                  >
                    <span className="w-3.5 shrink-0 text-center text-[11px]" aria-hidden>
                      {state === "done" ? <span className="text-success">✓</span> : current ? "→" : <span className="text-[#b9b7b0]">○</span>}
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
            <Link href={`/course/${course.id}/edit`} className="mt-3 block px-2 text-[12.5px] text-muted hover:text-ink">
              Edit roadmap
            </Link>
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
      .then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  async function signOut() {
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
