"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, scopePath } from "@/lib/client";
import type { Course, Scope, Source, Topic, Video } from "@/lib/types";
import { Lightbox } from "../Lightbox";
import { Label } from "../ui";
import { track } from "@/lib/analytics";

const CITE = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g;

/** Source numbers the explanation actually cites, so uncited search hits never show. */
export function citedSources(scope: Scope): Source[] {
  const used = new Set<number>();
  for (const text of [scope.explanation, ...scope.more])
    for (const m of text.matchAll(CITE)) m[1].split(/\s*,\s*/).forEach((n) => used.add(Number(n)));
  return (scope.sources ?? []).filter((s) => used.has(s.n));
}

/** "Go further" under an explanation: cited sources and videos on the same concept. */
export function References({ course, topic, scope }: { course: Course; topic: Topic; scope: Scope }) {
  const [videos, setVideos] = useState<Video[] | undefined>(scope.videos);
  const [playing, setPlaying] = useState<Video | null>(null);
  const requested = useRef(false);

  // Scopes explained before videos existed: look them up once.
  useEffect(() => {
    if (scope.videos || requested.current || !scope.explanation) return;
    requested.current = true;
    api<{ videos: Video[] }>(`${scopePath(course.id, topic.id, scope.id)}/videos`, { method: "POST" }).then(
      (r) => setVideos(r.videos),
      () => setVideos([]),
    );
  }, [course.id, topic.id, scope.id, scope.videos, scope.explanation]);

  const sources = citedSources(scope);
  const shown = scope.videos ?? videos;
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${scope.title} ${course.subject} explained`)}`;

  return (
    <section className="mt-10 border-t border-line pt-6" aria-label="Go further">
      <Label>Go further</Label>

      {sources.length > 0 && (
        <div className="mt-4">
          <div className="text-[13px] font-medium">Sources</div>
          <ol className="mt-2 flex flex-col gap-1.5">
            {sources.map((s) => (
              <li key={s.n} className="flex items-baseline gap-2 text-[13.5px]">
                <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[4px] bg-accent-light px-1 text-[11px] font-semibold text-accent">
                  {s.n}
                </span>
                <a href={s.url} target="_blank" rel="noreferrer" className="min-w-0 text-ink underline decoration-line underline-offset-2 hover:decoration-accent">
                  {s.title}
                </a>
                <span className="shrink-0 text-[12px] text-muted">Wikipedia ↗</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-[13px] font-medium">Watch</div>
          <a href={search} target="_blank" rel="noreferrer" className="text-[12.5px] text-muted hover:text-accent">
            {shown?.length ? "More on YouTube ↗" : ""}
          </a>
        </div>
        {shown === undefined ? (
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-video animate-pulse rounded-[6px] bg-[#efede7]" />
            ))}
          </div>
        ) : shown.length ? (
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((v) => (
              <button key={v.id} onClick={() => {
                  track("video_played");
                  setPlaying(v);
                }} className="group text-left cursor-pointer">
                <div className="relative aspect-video overflow-hidden rounded-[6px] border border-line bg-[#efede7]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail */}
                  <img src={v.thumbnail} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink/70 text-white transition-colors group-hover:bg-accent">
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                        <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
                      </svg>
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug text-ink">{v.title}</div>
                <div className="truncate text-[11.5px] text-muted">{v.channel}</div>
              </button>
            ))}
          </div>
        ) : (
          <a
            href={search}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-2 rounded-[6px] border border-line bg-surface px-3 py-2 text-[13px] text-ink hover:border-accent/40"
          >
            <span className="text-error" aria-hidden>
              ▶
            </span>
            Search YouTube for “{scope.title}” ↗
          </a>
        )}
      </div>

      {playing && <VideoModal video={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

/** Plays a video over the lesson (privacy-enhanced YouTube embed), so learners never leave the page. */
function VideoModal({ video, onClose }: { video: Video; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#171717]/85 px-4" onMouseDown={onClose} role="dialog" aria-modal aria-label={video.title}>
      <div className="np-modal-in w-full max-w-4xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="aspect-video overflow-hidden rounded-[10px] bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="h-full w-full"
          />
        </div>
        <div className="mt-3 flex items-start justify-between gap-4 text-white">
          <div className="min-w-0">
            <div className="text-[14.5px] font-medium leading-snug">{video.title}</div>
            <div className="text-[12.5px] text-white/60">{video.channel}</div>
          </div>
          <a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer" className="shrink-0 text-[12.5px] text-white/70 hover:text-white">
            Open on YouTube ↗
          </a>
        </div>
      </div>
      <button
        onClick={onClose}
        aria-label="Close video"
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[18px] text-white/90 hover:bg-white/20 cursor-pointer"
      >
        ×
      </button>
    </div>,
    document.body,
  );
}

/**
 * The lead image of the first cited Wikipedia article, under the explanation.
 * Real figures, credited and linked, at no API cost (comes with the summary we already fetch).
 */
export function WikiFigure({ scope }: { scope: Scope }) {
  const source = citedSources(scope).find((s) => s.image);
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);
  if (!source?.image || failed) return null;
  const image = source.image;

  return (
    <figure className="my-6">
      <button
        type="button"
        title="Click to enlarge"
        onClick={(e) => setOpen(e.currentTarget.querySelector("img"))}
        className="block w-full overflow-hidden rounded-[8px] border border-line bg-surface cursor-zoom-in"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Wikimedia-hosted image */}
        <img
          src={image.url}
          alt={`Illustration from the Wikipedia article "${source.title}"`}
          width={image.width}
          height={image.height}
          loading="lazy"
          onError={() => setFailed(true)}
          className={`mx-auto max-h-[360px] w-auto object-contain ${open ? "invisible" : ""}`}
        />
      </button>
      <figcaption className="mt-1.5 text-[12px] text-muted">
        Image:{" "}
        <a href={source.url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-accent">
          Wikipedia - {source.title}
        </a>{" "}
        (license and author on the article)
      </figcaption>
      {open && (
        <Lightbox
          src={image.url}
          alt={source.title}
          natural={{ width: image.width, height: image.height }}
          origin={open}
          maxScale={1.5}
          imageStyle={{ background: "#FFFFFF", objectFit: "contain" }}
          onClosed={() => setOpen(null)}
        />
      )}
    </figure>
  );
}
