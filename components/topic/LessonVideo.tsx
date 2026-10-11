"use client";

import { useEffect, useId, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { api, scopePath } from "@/lib/client";
import type { Course, Scope, SectionVideos, Topic, Video } from "@/lib/types";
import { Label } from "../ui";

// A video at the end of each lesson section (the first explanation, and every
// "Explain more"), chosen for what that section teaches and played right here.
// While it plays, scrolling on docks it to a small window in the corner, so the
// learner can keep reading without leaving NorthPole.

const PLAY_EVENT = "np-video-play";

type State =
  | { status: "loading" }
  | { status: "ready"; watch: SectionVideos }
  | { status: "off"; query: string }
  | { status: "none" };

export function LessonVideo({
  course,
  topic,
  scope,
  section,
}: {
  course: Course;
  topic: Topic;
  scope: Scope;
  section: "main" | number;
}) {
  const saved = section === "main" ? scope.watch : scope.watchMore?.[section];
  const [fetched, setFetched] = useState<State>({ status: "loading" });
  const requested = useRef(false);

  useEffect(() => {
    if (saved || requested.current) return;
    requested.current = true;
    api<{ configured: boolean; watch: SectionVideos | null }>(
      `${scopePath(course.id, topic.id, scope.id)}/videos`,
      { body: { section } },
    ).then(
      (r) =>
        setFetched(
          r.watch?.videos.length
            ? { status: "ready", watch: r.watch }
            : !r.configured
              ? { status: "off", query: `${scope.title} ${course.subject}` }
              : { status: "none" },
        ),
      () => setFetched({ status: "none" }),
    );
  }, [
    saved,
    course.id,
    course.subject,
    topic.id,
    scope.id,
    scope.title,
    section,
  ]);

  const state: State = saved
    ? saved.videos.length
      ? { status: "ready", watch: saved }
      : { status: "none" }
    : fetched;

  if (state.status === "none") return null;
  if (state.status === "off")
    return (
      <a
        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(state.query)}`}
        target="_blank"
        rel="noreferrer"
        className="mt-6 inline-flex items-center gap-2 rounded-[6px] border border-line bg-surface px-3 py-2 text-[13px] text-ink hover:border-accent/40"
      >
        <span className="text-error" aria-hidden>
          ▶
        </span>
        Search YouTube for “{scope.title}” ↗
      </a>
    );

  return (
    <section
      className="mt-8"
      aria-label={section === "main" ? "Watch" : "Watch: this part"}
    >
      <Label>{section === "main" ? "Watch" : "Watch · this part"}</Label>
      {state.status === "loading" ? (
        <div
          className="mt-2.5 aspect-video w-full max-w-[560px] animate-pulse rounded-[8px] bg-[#efede7]"
          aria-label="Finding a video for this section"
        />
      ) : (
        <Player videos={state.watch.videos} section={section} />
      )}
    </section>
  );
}

function Player({
  videos,
  section,
}: {
  videos: Video[];
  section: "main" | number;
}) {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  /** Distance from the right edge while docked: inside the lesson column, clear of the notes/threads panel. */
  const [dockRight, setDockRight] = useState(16);
  const [dismissedDock, setDismissedDock] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  const me = useId();
  const video = videos[current];

  // One video at a time: starting another one stops this one.
  useEffect(() => {
    const stop = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== me) setPlaying(false);
    };
    window.addEventListener(PLAY_EVENT, stop);
    return () => window.removeEventListener(PLAY_EVENT, stop);
  }, [me]);

  // Dock to the corner while playing and scrolled out of view.
  useEffect(() => {
    const el = slot.current;
    if (!el || !playing) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const column = el
          .closest("[data-lesson-column]")
          ?.getBoundingClientRect();
        if (column)
          setDockRight(Math.max(16, window.innerWidth - column.right + 16));
        setOffscreen(!entry.isIntersecting);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [playing]);

  const docked = playing && offscreen && !dismissedDock;

  function play(i = current) {
    setCurrent(i);
    setPlaying(true);
    setDismissedDock(false);
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: me }));
    track("video_played", {
      section: section === "main" ? "main" : "more",
      pick: i,
    });
  }

  return (
    <div className="mt-2.5 w-full max-w-[560px]">
      {/* The slot keeps the player's space in the lesson while it's docked. */}
      <div ref={slot} className="relative aspect-video w-full">
        {/* The same elements in both modes, so docking never restarts the video. */}
        <div
          style={docked ? { right: dockRight } : undefined}
          className={
            docked
              ? "np-modal-in fixed bottom-20 z-40 w-[min(340px,calc(100vw-2rem))]"
              : "absolute inset-0"
          }
        >
          {docked && (
            <div className="mb-1 flex items-center justify-between gap-2 rounded-[8px] bg-[#171717] py-1 pl-2.5 pr-1 text-[11.5px] text-white/80 shadow-[0_8px_24px_rgba(23,23,23,0.25)]">
              <span className="truncate">{video.title}</span>
              <span className="flex shrink-0 gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    slot.current?.scrollIntoView({
                      block: "center",
                      behavior: "smooth",
                    })
                  }
                  aria-label="Back to where this video is in the lesson"
                  title="Back to its place in the lesson"
                  className="flex h-6 w-6 items-center justify-center rounded-[5px] hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedDock(true)}
                  aria-label="Put the video back in the lesson"
                  title="Put it back in the lesson"
                  className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[14px] hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </span>
            </div>
          )}
          <div
            className={
              docked
                ? "aspect-video overflow-hidden rounded-[10px] bg-black shadow-[0_12px_40px_rgba(23,23,23,0.35)]"
                : "h-full overflow-hidden rounded-[8px] border border-line bg-black"
            }
          >
            {playing ? (
              <iframe
                key={video.id}
                src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&playsinline=1`}
                title={video.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="h-full w-full"
              />
            ) : (
              <button
                type="button"
                onClick={() => play()}
                className="group relative block h-full w-full cursor-pointer"
                aria-label={`Play: ${video.title}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail */}
                <img
                  src={video.thumbnail}
                  alt=""
                  className="h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
                />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink/75 text-white transition-colors group-hover:bg-accent">
                    <svg width="16" height="16" viewBox="0 0 12 12" aria-hidden>
                      <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
                    </svg>
                  </span>
                </span>
                {video.duration && (
                  <span className="absolute bottom-2 right-2 rounded-[4px] bg-ink/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
                    {video.duration}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="line-clamp-2 text-[13.5px] font-medium leading-snug text-ink">
            {video.title}
          </div>
          <div className="truncate text-[12px] text-muted">
            {video.channel}
            {video.duration ? ` · ${video.duration}` : ""}
          </div>
        </div>
        <a
          href={`https://www.youtube.com/watch?v=${video.id}`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-[12px] text-muted hover:text-accent"
        >
          YouTube ↗
        </a>
      </div>

      {videos.length > 1 && (
        <div className="mt-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            Other picks
          </div>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {videos.map((v, i) =>
              i === current ? null : (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    track("video_swapped");
                    play(i);
                  }}
                  className="group flex items-center gap-2.5 rounded-[6px] p-1 text-left hover:bg-[#efede7] cursor-pointer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail */}
                  <img
                    src={v.thumbnail}
                    alt=""
                    className="aspect-video w-[88px] shrink-0 rounded-[4px] object-cover"
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[12.5px] leading-snug text-ink">
                      {v.title}
                    </span>
                    <span className="block truncate text-[11.5px] text-muted">
                      {v.channel}
                      {v.duration ? ` · ${v.duration}` : ""}
                    </span>
                  </span>
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
