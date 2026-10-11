"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, coursePath, scopePath, streamPost } from "@/lib/client";
import { isComplete, isSettled, isSkipped } from "@/lib/progress";
import type { Course, Scope, Source } from "@/lib/types";
import { AppShell } from "../AppShell";
import { Markdown } from "../Markdown";
import { Button, ErrorNote, Label, Spinner } from "../ui";
import { useCourse } from "../useCourse";
import { ScopeTimeline } from "./ScopeTimeline";
import { LessonVideo } from "./LessonVideo";
import { References, WikiFigure } from "./References";
import { SelectionToolbar } from "./Selection";
import { useLessonHighlights, type Anchor } from "./Highlights";
import { ThreadsPanel, type PanelHandle } from "./ThreadsPanel";
import { track } from "@/lib/analytics";

/**
 * Topic page (spec §4.4): heading + scope timeline fixed at the top, a
 * two-column canvas (explanation | threads) once a scope is started, and a
 * bottom bar with Previous / progress / Next.
 */
export function TopicView({
  courseId,
  topicId,
  initialScopeId,
  focusThreadId,
}: {
  courseId: string;
  topicId: string;
  initialScopeId?: string;
  focusThreadId?: string;
}) {
  const router = useRouter();
  const { data, setData, error, reload } = useCourse(courseId);
  const course = data?.course;
  const topic = course?.topics.find((t) => t.id === topicId);
  const topicIndex = course?.topics.findIndex((t) => t.id === topicId) ?? -1;
  const scopes = topic?.scopes ?? null;

  const [picked, setIndex] = useState<number | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [stream, setStream] = useState<{ scopeId: string; mode: "start" | "more"; text: string; sources?: Source[] } | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const requested = useRef(false);
  const panel = useRef<PanelHandle>(null);
  const lesson = useRef<HTMLElement>(null);

  const applyCourse = useCallback((c: Course) => setData((d) => (d ? { ...d, course: c } : d)), [setData]);

  // Lazy scope generation when the topic is first opened (spec §9.5).
  const generate = useCallback(
    async (regenerate = false) => {
      setGenerating(true);
      setGenError(null);
      try {
        const { course } = await api<{ course: Course }>(`${coursePath(courseId)}/topics/${topicId}/scopes`, { body: { regenerate } });
        applyCourse(course);
        if (regenerate) setIndex(0);
      } catch (e) {
        setGenError(e instanceof Error ? e.message : String(e));
      } finally {
        setGenerating(false);
      }
    },
    [courseId, topicId, applyCourse],
  );

  useEffect(() => {
    if (course?.status === "draft") router.replace(`/course/${courseId}`);
    if (topic && topic.scopes === null && !requested.current) {
      requested.current = true;
      generate();
    }
  }, [course?.status, topic, generate, router, courseId]);

  // Starting scope until the learner navigates: deep link, else last visited, else first incomplete.
  const index = useMemo(() => {
    if (picked !== null) return picked;
    if (!scopes || !course) return null;
    let i = initialScopeId ? scopes.findIndex((s) => s.id === initialScopeId) : -1;
    if (i < 0 && course.lastVisited?.topicId === topicId) i = scopes.findIndex((s) => s.id === course.lastVisited?.scopeId);
    if (i < 0) i = scopes.findIndex((s) => !isSettled(s));
    return Math.max(0, i);
  }, [picked, scopes, course, initialScopeId, topicId]);

  const scope: Scope | undefined = scopes && index !== null ? scopes[index] : undefined;

  // Passages quoted by threads and notes, underlined in the lesson.
  const anchors = useMemo<Anchor[]>(
    () =>
      scope
        ? [
            ...scope.threads.flatMap((t) =>
              t.messages.flatMap((m, i) => (m.quote ? [{ key: `thread:${t.id}:${i}`, kind: "thread" as const, id: t.id, quote: m.quote }] : [])),
            ),
            ...(scope.notes ?? []).flatMap((n) => (n.quote ? [{ key: `note:${n.id}`, kind: "note" as const, id: n.id, quote: n.quote }] : [])),
          ]
        : [],
    [scope],
  );
  const showInLesson = useLessonHighlights(
    lesson,
    anchors,
    // Re-match once the lesson text settles (not on every streamed chunk).
    stream ? "streaming" : `${scope?.id}:${scope?.explanation.length}:${scope?.more.length}`,
    (a) => panel.current?.reveal(a.kind, a.id),
  );

  // Remember where the learner is ("continue where you left off", spec §6).
  useEffect(() => {
    if (!scope) return;
    api(coursePath(courseId), { method: "PATCH", body: { lastVisited: { topicId, scopeId: scope.id } } }).catch(() => undefined);
  }, [scope?.id, courseId, topicId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function explain(mode: "start" | "more") {
    track(mode === "start" ? "scope_started" : "explain_more");
    if (!scope || stream) return;
    setStreamError(null);
    setStream({ scopeId: scope.id, mode, text: "" });
    try {
      const res = await streamPost(
        `${scopePath(courseId, topicId, scope.id)}/explain`,
        { mode },
        (text) => setStream((s) => (s ? { ...s, text } : s)),
        // Sources arrive with the response headers, so citation chips work while text streams.
        (r) => {
          try {
            const sources = JSON.parse(decodeURIComponent(r.headers.get("X-Sources") ?? "")) as Source[];
            setStream((s) => (s ? { ...s, sources } : s));
          } catch {}
        },
      );
      if (res.error) setStreamError(res.error);
      await reload();
    } catch (e) {
      setStreamError(e instanceof Error ? e.message : String(e));
    } finally {
      setStream(null);
    }
  }

  /** Writes compact state + recall card in the background (spec §5.6). */
  function complete(s: Scope, how: "done" | "known" | "skipped") {
    api<{ course: Course; dueCount: number }>(`${scopePath(courseId, topicId, s.id)}/complete`, { body: { how } }).then(
      ({ course, dueCount }) => setData((d) => (d ? { ...d, course, dueCount } : d)),
      (e) => setStreamError(`Couldn't save progress: ${e.message}`),
    );
    // Optimistic status so the timeline updates immediately.
    setData((d) => {
      if (!d) return d;
      const c = structuredClone(d.course);
      const sc = c.topics.find((t) => t.id === topicId)?.scopes?.find((x) => x.id === s.id);
      if (sc && how === "skipped") {
        if (sc.status === "not_started") sc.status = "skipped";
      } else if (sc && sc.status !== "done") sc.status = how === "done" && !sc.explanation ? "known" : how;
      return { ...d, course: c };
    });
  }

  function go(i: number) {
    setStreamError(null);
    setIndex(i);
  }

  function next() {
    if (!scope || !scopes || index === null) return;
    if (scope.explanation && !isComplete(scope)) {
      track("scope_completed");
      complete(scope, "done");
    } else if (scope.status === "not_started") {
      // Moving past a concept without starting it: shown amber, not as learned.
      track("scope_skipped");
      complete(scope, "skipped");
    }
    if (index < scopes.length - 1) go(index + 1);
    else if (course && topicIndex < course.topics.length - 1) router.push(`/course/${courseId}/${course.topics[topicIndex + 1].id}`);
    else router.push("/");
  }

  function knowThis() {
    track("scope_marked_known");
    if (!scope || !scopes || index === null) return;
    complete(scope, "known");
    if (index < scopes.length - 1) go(index + 1);
  }

  const started = !!scope && (!!scope.explanation || stream?.scopeId === scope.id);
  const canRegenerate = !stream && !!scopes && !scopes.some((s) => s.status !== "not_started" || s.threads.length > 0 || !!s.notes?.length);
  const lastScope = !!scopes && index === scopes.length - 1;
  const nextTopic = course && topicIndex >= 0 ? course.topics[topicIndex + 1] : undefined;

  return (
    <AppShell course={course} activeTopicId={topicId} dueCount={data?.dueCount}>
      {error && (
        <div className="p-10">
          <ErrorNote message={error} />
        </div>
      )}
      {!course && !error && (
        <div className="p-10 text-muted">
          <Spinner />
        </div>
      )}
      {course && !topic && (
        <div className="p-10">
          <ErrorNote message="This topic no longer exists in the roadmap." />
        </div>
      )}

      {course && topic && (
        <div className="flex h-full min-h-0 flex-col">
          {/* Top fixed */}
          <header className="shrink-0 border-b border-line px-5 pt-6 pb-4 md:px-10">
            <div className="flex items-baseline justify-between gap-4">
              <Label>
                Topic {String(topicIndex + 1).padStart(2, "0")} of {course.topics.length} · {course.title}
              </Label>
              {canRegenerate && (
                <button
                  onClick={() => generate(true)}
                  disabled={generating}
                  className="text-[12px] text-muted hover:text-ink disabled:opacity-50 cursor-pointer"
                  title="Allowed until you start this topic"
                >
                  Regenerate concepts
                </button>
              )}
            </div>
            <h1 className="mt-1.5 font-serif text-[30px] leading-tight font-semibold tracking-tight md:text-[34px]">{topic.title}</h1>
            {topic.summary && <p className="mt-1 max-w-2xl text-[14.5px] text-muted">{topic.summary}</p>}
            {scopes && index !== null && <ScopeTimeline scopes={scopes} index={index} onSelect={go} />}
          </header>

          {/* Canvas */}
          <div className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
            {(generating || (!scopes && !genError)) && (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
                <Spinner className="text-accent" />
                <div className="mt-4 font-serif text-[20px] font-semibold">Breaking {topic.title} into concepts…</div>
                <p className="mt-1 text-[14px] text-muted">One concept per scope, so each can be recalled and connected later.</p>
              </div>
            )}
            {genError && !generating && (
              <div className="flex-1 p-10">
                <ErrorNote message={genError} onRetry={() => generate()} />
              </div>
            )}

            {scope && !generating && !started && (
              <ScopeIntro
                scope={scope}
                index={index!}
                total={scopes!.length}
                onStart={() => explain("start")}
                onKnow={knowThis}
                error={streamError}
              />
            )}

            {scope && !generating && started && (
              <>
                <section data-lesson-column className="min-w-0 md:flex-1 md:overflow-y-auto">
                  <article ref={lesson} className="mx-auto max-w-[68ch] px-5 py-8 md:px-10 md:py-10">
                    <Label>
                      Scope {index! + 1} of {scopes!.length}
                      {scope.status === "done" && <span className="ml-2 normal-case tracking-normal text-success">✓ Done</span>}
                      {scope.status === "known" && <span className="ml-2 normal-case tracking-normal text-success">✓ Known</span>}
                    </Label>
                    <h2 className="mt-2 font-serif text-[26px] leading-snug font-semibold">{scope.title}</h2>

                    <div className={`mt-5 ${stream?.mode === "start" ? "caret" : ""}`} data-quote-source={stream?.mode === "start" ? undefined : "lesson"}>
                      <Markdown
                        text={stream?.mode === "start" ? stream.text : scope.explanation}
                        streaming={stream?.mode === "start"}
                        citations={stream?.sources ?? scope.sources}
                      />
                    </div>
                    {!stream && <WikiFigure scope={scope} />}
                    {/* A video for what the first lesson taught. */}
                    {stream?.mode !== "start" && scope.explanation && (
                      <LessonVideo key={`${scope.id}:main`} course={course} topic={topic} scope={scope} section="main" />
                    )}

                    {scope.more.map((m, i) => (
                      <div key={i} className="mt-8 border-t border-line pt-6">
                        <Label className="mb-3">Deeper</Label>
                        <div data-quote-source="lesson">
                          <Markdown text={m} citations={scope.sources} />
                        </div>
                        {/* ...and one for what each deeper section adds. */}
                        <LessonVideo key={`${scope.id}:${i}`} course={course} topic={topic} scope={scope} section={i} />
                      </div>
                    ))}
                    {stream?.mode === "more" && (
                      <div className="mt-8 border-t border-line pt-6">
                        <Label className="mb-3">Deeper</Label>
                        <div className="caret">
                          <Markdown text={stream.text} streaming citations={scope.sources} />
                        </div>
                      </div>
                    )}

                    {streamError && (
                      <div className="mt-6">
                        <ErrorNote message={streamError} />
                      </div>
                    )}

                    {!stream && (
                      <div className="mt-8 flex flex-wrap items-center gap-2">
                        <Button size="sm" onClick={() => explain("more")}>
                          Explain more
                        </Button>
                        {!isComplete(scope) && (
                          <Button size="sm" variant="quiet" onClick={knowThis} title="Mark as known and move on - it still enters your recall queue">
                            I know this
                          </Button>
                        )}
                      </div>
                    )}

                    {!stream && scope.explanation && <References scope={scope} />}
                  </article>
                </section>
                <aside className="flex min-h-[420px] flex-col border-t border-line bg-[#fbfaf7] md:min-h-0 md:w-[380px] md:shrink-0 md:border-t-0 md:border-l lg:w-[420px]">
                  <ThreadsPanel
                    key={scope.id}
                    course={course}
                    topic={topic}
                    scope={scope}
                    connections={data!.connections}
                    focusThreadId={scope.id === initialScopeId ? focusThreadId : undefined}
                    onChanged={reload}
                    handle={panel}
                    onShowInLesson={showInLesson}
                  />
                </aside>
                <SelectionToolbar onPick={(quote, mode, trimmed) => panel.current?.attach(quote, mode, trimmed)} />
              </>
            )}
          </div>

          {/* Bottom bar */}
          {scopes && index !== null && (
            <footer className="flex shrink-0 items-center gap-4 border-t border-line bg-surface px-4 py-2.5 md:px-6">
              <Button size="sm" variant="ghost" onClick={() => go(index - 1)} disabled={index === 0}>
                ← Previous
              </Button>
              <TopicProgress scopes={scopes} index={index} />
              <Button size="sm" variant={lastScope ? "primary" : "ghost"} onClick={next} disabled={!!stream}>
                {lastScope ? (nextTopic ? `Next topic →` : "Finish course") : "Next →"}
              </Button>
            </footer>
          )}
        </div>
      )}
    </AppShell>
  );
}

function ScopeIntro({
  scope,
  index,
  total,
  onStart,
  onKnow,
  error,
}: {
  scope: Scope;
  index: number;
  total: number;
  onStart: () => void;
  onKnow: () => void;
  error: string | null;
}) {
  return (
    <div className="flex flex-1 items-start justify-center overflow-y-auto px-5 py-14 md:py-20">
      <div className="w-full max-w-[60ch]">
        <Label>
          Scope {index + 1} of {total}
          {scope.status === "known" && <span className="ml-2 normal-case tracking-normal text-success">✓ Marked as known</span>}
        </Label>
        <h2 className="mt-2 font-serif text-[30px] leading-tight font-semibold">{scope.title}</h2>
        <p className="mt-2 text-[16px] leading-relaxed text-muted">{scope.brief}</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={onStart}>
            {scope.status === "known" ? "Explain it anyway" : "Start"}
          </Button>
          {!isComplete(scope) && (
            <Button variant="quiet" onClick={onKnow} title="Skip ahead - it still enters your recall queue, so the claim gets checked">
              I know this
            </Button>
          )}
        </div>
        {error && (
          <div className="mt-6">
            <ErrorNote message={error} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The topic's concepts as segments: green learned, amber skipped, dark where
 * you are, grey not yet - so progress shows what was learned versus skipped.
 */
function TopicProgress({ scopes, index }: { scopes: Scope[]; index: number }) {
  const learned = scopes.filter(isComplete).length;
  const skipped = scopes.filter(isSkipped).length;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="flex h-[6px] flex-1 gap-[3px]" role="img" aria-label={`${learned} learned, ${skipped} skipped, of ${scopes.length} concepts`}>
        {scopes.map((s, i) => (
          <span
            key={s.id}
            title={`${s.title}${isComplete(s) ? " · learned" : isSkipped(s) ? " · skipped" : ""}`}
            className={`h-full flex-1 rounded-full transition-colors duration-300 ${
              isComplete(s) ? "bg-accent" : isSkipped(s) ? "bg-amber" : i === index ? "bg-ink/35" : "bg-line"
            } ${i === index ? "ring-1 ring-ink/40 ring-offset-1" : ""}`}
          />
        ))}
      </div>
      <span className="shrink-0 text-[12px] tabular-nums text-muted">
        <span className="hidden sm:inline">
          Scope {index + 1} of {scopes.length} ·{" "}
        </span>
        {learned} learned
        {skipped > 0 && <span className="text-warning"> · {skipped} skipped</span>}
      </span>
    </div>
  );
}
