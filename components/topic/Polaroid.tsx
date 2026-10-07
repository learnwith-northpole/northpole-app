"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { Figure } from "@/lib/types";
import { signedUrls } from "@/lib/uploads";
import { Lightbox } from "../Lightbox";

// @polaroid: AI image generation inside threads. The learner stays in control
// of a small daily budget: images are only made when a message starts with
// @polaroid (typed, picked from the "@" menu, or inserted by the camera button).

export const POLAROID = "@polaroid";

/** The image request if the message is a @polaroid command, otherwise null. */
export function parsePolaroid(text: string): string | null {
  const m = text.match(/^\s*@polaroid\b\s*([\s\S]*)$/i);
  return m ? m[1].trim() : null;
}

/** True while the learner is typing the start of a command ("@", "@po"), to offer the menu. */
export const isCommandPrefix = (text: string) => /^@[a-z]*$/i.test(text) && POLAROID.startsWith(text.toLowerCase());

/** Inserts the @polaroid command at the start of a draft (keeps what was typed). */
export const withPolaroid = (d: string) => (parsePolaroid(d) !== null ? d : `${POLAROID} ${d.trim()}`.trimEnd() + " ");

/**
 * Command behaviour for any text box (new question or follow-up): "@" opens
 * the menu, Tab/Enter picks @polaroid, Esc dismisses it.
 */
export function useCommandInput<E extends HTMLInputElement | HTMLTextAreaElement>(value: string, setValue: (v: string) => void) {
  const [dismissed, setDismissed] = useState(false);
  const ref = useRef<E>(null);
  const showMenu = isCommandPrefix(value) && !dismissed;

  function pick() {
    setValue(isCommandPrefix(value) ? `${POLAROID} ` : withPolaroid(value));
    setDismissed(false);
    requestAnimationFrame(() => {
      const el = ref.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }

  function onChange(v: string) {
    setValue(v);
    if (!isCommandPrefix(v)) setDismissed(false);
  }

  /** Returns true when the key was handled by the command menu. */
  function onKeyDown(e: React.KeyboardEvent): boolean {
    if (!showMenu) return false;
    if (e.key === "Tab" || e.key === "Enter") {
      e.preventDefault();
      pick();
      return true;
    }
    if (e.key === "Escape") {
      setDismissed(true);
      return true;
    }
    return false;
  }

  return { ref, showMenu, pick, onChange, onKeyDown, polaroidMode: parsePolaroid(value) !== null };
}

export interface Quota {
  configured: boolean;
  limit: number;
  remaining: number;
}

export function usePolaroidQuota() {
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    api<Quota>("/api/polaroid").then(setQuota, () => undefined);
  }, []);
  return [quota, setQuota] as const;
}

export function quotaLabel(q: Quota | null) {
  if (!q) return "";
  if (!q.configured) return "not set up yet";
  return q.remaining === 0 ? "none left today" : `${q.remaining} of ${q.limit} left today`;
}

export function CameraIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h3l2-2.5h6L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** Suggestion shown while typing "@": pick it with Enter/Tab or a click. */
export function CommandMenu({ quota, onPick }: { quota: Quota | null; onPick: () => void }) {
  return (
    <div role="listbox" aria-label="Commands" className="np-nudge mb-2 overflow-hidden rounded-[8px] border border-line bg-surface shadow-[0_8px_24px_rgba(23,23,23,0.08)]">
      <button
        type="button"
        role="option"
        aria-selected
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPick}
        className="flex w-full items-center gap-3 bg-accent-light/50 px-3 py-2 text-left cursor-pointer"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-surface text-accent">
          <CameraIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium text-ink">
            @polaroid <span className="font-normal text-muted">· Generate an image</span>
          </span>
          <span className="block text-[12px] text-muted">Describe a picture; NorthPole adds what you&apos;re learning · {quotaLabel(quota)}</span>
        </span>
        <kbd className="shrink-0 rounded-[4px] border border-line px-1.5 text-[11px] text-muted">Tab</kbd>
      </button>
    </div>
  );
}

/** Shown above the composer once a message starts with @polaroid. */
export function PolaroidChip({ quota }: { quota: Quota | null }) {
  const blocked = quota && (!quota.configured || quota.remaining === 0);
  return (
    <div className={`mb-2 flex items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] ${blocked ? "bg-[#fbf3f2] text-error" : "bg-accent-light/60 text-accent"}`}>
      <CameraIcon size={14} />
      <span className="min-w-0 flex-1">
        {quota && !quota.configured
          ? "Image generation isn't set up on this NorthPole yet."
          : quota?.remaining === 0
            ? "You've used today's polaroids. They refresh at 00:00 UTC."
            : "Polaroid: an AI image of what you describe, shaped by this concept."}
      </span>
      {quota?.configured && quota.remaining > 0 && <span className="shrink-0 tabular-nums text-accent/80">{quota.remaining} left</span>}
    </div>
  );
}

/** While the image is being generated: an undeveloped print. */
export function PolaroidDeveloping() {
  return (
    <div className="mt-2.5 w-full max-w-[300px] -rotate-1 rounded-[3px] bg-white p-2.5 pb-9 shadow-[0_6px_20px_rgba(23,23,23,0.12)]">
      <div className="np-develop aspect-[4/3] w-full rounded-[2px]" />
      <div className="mt-2 font-serif text-[13px] italic text-muted">Developing your polaroid…</div>
      <div className="mt-0.5 text-[11px] text-muted">Usually takes 20–40 seconds.</div>
    </div>
  );
}

/** A generated image, shown as a polaroid print. Click to enlarge and download. */
export function PolaroidPrint({ path, caption }: { path: string; caption: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState<{ origin: HTMLElement; natural: { width: number; height: number } } | null>(null);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let cancelled = false;
    signedUrls([path]).then(
      (u) => !cancelled && setUrl(u[path] ?? null),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [path]);

  async function download() {
    if (!url) return;
    const blob = await (await fetch(url)).blob();
    const href = URL.createObjectURL(blob);
    const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
    Object.assign(document.createElement("a"), { href, download: `northpole-polaroid.${ext}` }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <figure className="mt-2.5 w-full max-w-[300px] -rotate-1 rounded-[3px] bg-white p-2.5 pb-3 shadow-[0_6px_20px_rgba(23,23,23,0.12)] transition-transform hover:rotate-0">
      <button
        type="button"
        title="Click to enlarge"
        disabled={!url}
        onClick={() => img.current?.naturalWidth && setOpen({ origin: img.current, natural: { width: img.current.naturalWidth, height: img.current.naturalHeight } })}
        className="block w-full cursor-zoom-in"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed private URL
          <img ref={img} src={url} alt={caption} className={`aspect-[4/3] w-full rounded-[2px] object-cover ${open ? "invisible" : ""}`} />
        ) : (
          <div className="np-develop aspect-[4/3] w-full rounded-[2px]" />
        )}
      </button>
      <figcaption className="mt-2 font-serif text-[13px] italic leading-snug text-ink/80">{caption}</figcaption>
      <div className="mt-1.5 text-[10.5px] uppercase tracking-[0.08em] text-muted">AI-generated · not a factual figure</div>
      {open && url && (
        <Lightbox
          src={url}
          alt={caption}
          natural={open.natural}
          origin={open.origin}
          onClosed={() => setOpen(null)}
          toolbar={
            <div className="flex items-center gap-2 rounded-[10px] border border-white/10 bg-[#171717]/90 p-1.5 text-[13px] text-white shadow-lg">
              <span className="max-w-[46ch] truncate px-2 text-white/70">{caption}</span>
              <button type="button" onClick={download} className="rounded-[6px] bg-accent px-3 py-1.5 font-medium hover:bg-[#1f5446] cursor-pointer">
                Download
              </button>
            </div>
          }
        />
      )}
    </figure>
  );
}

/**
 * An accurate, real figure (Wikimedia Commons) shown with an AI depiction of a
 * real-world thing - image models get exact setups wrong, so learners always
 * get a trustworthy reference too. Title, author and license are required by
 * Commons licenses.
 */
export function RealFigure({ figure }: { figure: Figure }) {
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className="mt-4 w-full max-w-[340px] rounded-[8px] border border-line bg-surface p-2.5">
      <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-success">
        <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
        Real figure · accurate reference
      </div>
      <button type="button" title="Click to enlarge" onClick={(e) => setOpen(e.currentTarget.querySelector("img"))} className="block w-full cursor-zoom-in">
        {/* eslint-disable-next-line @next/next/no-img-element -- Wikimedia-hosted image */}
        <img
          src={figure.url}
          alt={figure.title}
          width={figure.width}
          height={figure.height}
          loading="lazy"
          onError={() => setFailed(true)}
          className={`mx-auto max-h-[220px] w-auto rounded-[4px] bg-white object-contain ${open ? "invisible" : ""}`}
        />
      </button>
      <figcaption className="mt-2 text-[12px] leading-snug text-muted">
        <a href={figure.pageUrl} target="_blank" rel="noreferrer" className="text-ink underline decoration-line underline-offset-2 hover:decoration-accent">
          {figure.title}
        </a>
        <span className="block">
          {figure.author} · {figure.license} · Wikimedia Commons
        </span>
      </figcaption>
      {open && (
        <Lightbox
          src={figure.url}
          alt={figure.title}
          natural={{ width: figure.width, height: figure.height }}
          origin={open}
          imageStyle={{ background: "#FFFFFF", objectFit: "contain" }}
          onClosed={() => setOpen(null)}
        />
      )}
    </figure>
  );
}
