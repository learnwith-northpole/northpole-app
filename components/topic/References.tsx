"use client";

import { useState } from "react";
import type { Scope, Source } from "@/lib/types";
import { Lightbox } from "../Lightbox";
import { Label } from "../ui";

const CITE = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g;

/** Source numbers the explanation actually cites, so uncited search hits never show. */
export function citedSources(scope: Scope): Source[] {
  const used = new Set<number>();
  for (const text of [scope.explanation, ...scope.more])
    for (const m of text.matchAll(CITE)) m[1].split(/\s*,\s*/).forEach((n) => used.add(Number(n)));
  return (scope.sources ?? []).filter((s) => used.has(s.n));
}

/** "Go further" under an explanation: the sources it cites. (Videos sit inside the lesson: LessonVideo.) */
export function References({ scope }: { scope: Scope }) {
  const sources = citedSources(scope);
  if (!sources.length) return null;

  return (
    <section className="mt-10 border-t border-line pt-6" aria-label="Go further">
      <Label>Go further</Label>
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
    </section>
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
