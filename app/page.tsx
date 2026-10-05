"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useConfirm } from "@/components/ConfirmDialog";
import { CourseCard } from "@/components/CourseCard";
import { OnboardingModal } from "@/components/OnboardingModal";
import { Button, ErrorNote, Label, Spinner } from "@/components/ui";
import { api, relativeDay, type CoursesResponse } from "@/lib/client";

export default function Dashboard() {
  const [data, setData] = useState<CoursesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);

  const load = useCallback(() => {
    api<CoursesResponse>("/api/courses").then(setData, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const [confirm, confirmDialog] = useConfirm();

  async function remove(id: string, title: string) {
    const ok = await confirm({
      title: `Delete "${title}"?`,
      body: "All of its topics, threads, connections and recall cards will be removed. This can't be undone.",
      confirmLabel: "Delete course",
      danger: true,
    });
    if (!ok) return;
    await api(`/api/courses/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <AppShell dueCount={data?.dueCount}>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-5 py-10 md:px-10 md:py-14">
          <div className="flex items-end justify-between gap-4">
            <div>
              <Label>Your learning</Label>
              <h1 className="mt-2 font-serif text-[34px] leading-tight font-semibold tracking-tight">Dashboard</h1>
            </div>
            <Button onClick={() => setOnboarding(true)}>+ New course</Button>
          </div>

          {error && (
            <div className="mt-8">
              <ErrorNote message={error} onRetry={load} />
            </div>
          )}
          {!data && !error && (
            <div className="mt-10 text-muted">
              <Spinner />
            </div>
          )}

          {data && (
            <>
              <ImportLocal onImported={load} />
              <NextUp data={data} onNew={() => setOnboarding(true)} />

              <section className="mt-12">
                <div className="flex items-baseline justify-between">
                  <Label>Your courses{data.courses.length ? ` · ${data.courses.length}` : ""}</Label>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[...data.courses].reverse().map((c) => (
                    <CourseCard key={c.id} course={c} onDelete={() => remove(c.id, c.title)} />
                  ))}
                  <button
                    onClick={() => setOnboarding(true)}
                    className="flex min-h-[180px] flex-col items-center justify-center rounded-[10px] border border-dashed border-line text-center text-muted transition-colors hover:border-accent/50 hover:bg-accent-light/30 hover:text-accent cursor-pointer"
                  >
                    <span className="text-[22px] leading-none">+</span>
                    <span className="mt-2 text-[14px] font-medium">Start a new course</span>
                    <span className="mt-0.5 text-[12.5px]">Name a subject or describe your goal</span>
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
      {onboarding && <OnboardingModal onClose={() => setOnboarding(false)} />}
      {confirmDialog}
    </AppShell>
  );
}

/** The single recommended next action (spec §4.1, §8.3) plus the review queue line. */
function NextUp({ data, onNew }: { data: CoursesResponse; onNew: () => void }) {
  const { next, dueCount, nextDue } = data;
  return (
    <section className="mt-10 rounded-[8px] border border-line bg-surface px-6 py-5">
      <Label>Up next</Label>
      {next.kind === "review" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-serif text-[22px] font-semibold">
              Review {next.count} {next.count === 1 ? "card" : "cards"}
            </div>
            <div className="mt-0.5 text-[14px] text-muted">Recall comes first. It keeps what you&apos;ve learned from fading.</div>
          </div>
          <Link href="/review">
            <Button variant="primary">Start review</Button>
          </Link>
        </div>
      )}
      {next.kind === "continue" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="font-serif text-[22px] font-semibold">
              {next.topicTitle}
              {next.scopeTitle && <span className="font-normal text-muted"> · {next.scopeTitle}</span>}
            </div>
            <div className="mt-0.5 text-[14px] text-muted">{next.courseTitle}</div>
          </div>
          <Link href={`/course/${next.courseId}/${next.topicId}`}>
            <Button variant="primary">Continue →</Button>
          </Link>
        </div>
      )}
      {next.kind === "new" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div className="font-serif text-[22px] font-semibold">What do you want to learn?</div>
          <Button variant="primary" onClick={onNew}>
            Start a course
          </Button>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
        {dueCount > 0 ? (
          <span>
            <span className="font-medium text-amber">{dueCount} due</span> for review
          </span>
        ) : nextDue ? (
          <span>No reviews due · next review {relativeDay(nextDue)}</span>
        ) : (
          <span>No recall cards yet - finishing a scope creates one.</span>
        )}
      </div>
    </section>
  );
}

/** Offers to move pre-account progress from this machine into the signed-in account. */
function ImportLocal({ onImported }: { onImported: () => void }) {
  const [local, setLocal] = useState<{ available: boolean; courses: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ available: boolean; courses: string[] }>("/api/import-local").then(setLocal, () => undefined);
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/import-local", { method: "POST" });
      setLocal(null);
      onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!local?.available) return null;
  return (
    <section className="mt-10 rounded-[8px] border border-line border-l-2 border-l-amber bg-surface px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[15px] font-medium">Progress from before accounts</div>
          <div className="mt-0.5 text-[13.5px] text-muted">
            {local.courses.join(", ")} - saved on this computer. Import it into this account?
          </div>
        </div>
        <Button variant="primary" size="sm" onClick={run} disabled={busy}>
          {busy ? "Importing…" : "Import"}
        </Button>
      </div>
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
    </section>
  );
}
