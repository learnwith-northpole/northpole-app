"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Full-screen image preview that grows out of its thumbnail and collapses back
// into it, like an iOS app opening from its home-screen icon. The open image
// starts as an exact visual copy of the thumbnail (same position, size, crop
// and corner radius) and animates to its final place; closing reverses it.

const EASE_OPEN = "cubic-bezier(0.32, 0.72, 0, 1)"; // iOS-style ease-out
const EASE_CLOSE = "cubic-bezier(0.4, 0, 0.6, 1)";
const THUMB_RADIUS = 6;
const FULL_RADIUS = 10;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the image ends up: fitted inside the viewport, centered (above the toolbar, if any). */
function finalBox(natW: number, natH: number, maxScale: number, toolbar: boolean): Box {
  const maxW = window.innerWidth * 0.9;
  const maxH = window.innerHeight * (toolbar ? 0.76 : 0.86);
  const s = Math.min(maxW / natW, maxH / natH, maxScale);
  const width = natW * s;
  const height = natH * s;
  const top = (window.innerHeight - height) / 2 - (toolbar ? 32 : 0);
  return { left: (window.innerWidth - width) / 2, top, width, height };
}

/**
 * Transform + clip that make the final-size image look exactly like the
 * object-cover thumbnail: uniform scale so it covers the thumb, then clip the
 * overflow so the crop matches.
 */
function thumbFrame(final: Box, thumb: DOMRect) {
  const s = Math.max(thumb.width / final.width, thumb.height / final.height);
  const dx = thumb.left + thumb.width / 2 - (final.left + final.width / 2);
  const dy = thumb.top + thumb.height / 2 - (final.top + final.height / 2);
  const insetX = (final.width - thumb.width / s) / 2;
  const insetY = (final.height - thumb.height / s) / 2;
  return {
    transform: `translate(${dx}px, ${dy}px) scale(${s})`,
    clipPath: `inset(${insetY}px ${insetX}px round ${THUMB_RADIUS / s}px)`,
  };
}

const OPEN_FRAME = { transform: "translate(0px, 0px) scale(1)", clipPath: `inset(0px 0px round ${FULL_RADIUS}px)` };

export function Lightbox({
  src,
  alt,
  natural,
  origin,
  onClosed,
  maxScale = 1.5,
  imageStyle,
  toolbar,
}: {
  src: string;
  alt: string;
  natural: { width: number; height: number };
  /** The thumbnail it opens from. The caller hides it while open, so the image appears to lift out of it. */
  origin: HTMLElement;
  onClosed: () => void;
  /** Upper zoom limit; vector images (diagrams) can go higher without blurring. */
  maxScale?: number;
  /** Extra styles for the image, e.g. a white backing for transparent diagrams. */
  imageStyle?: CSSProperties;
  /** Controls shown under the image (e.g. download options). */
  toolbar?: ReactNode;
}) {
  const img = useRef<HTMLImageElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const [box, setBox] = useState(() => finalBox(natural.width, natural.height, maxScale, !!toolbar));
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Open: start as the thumbnail, grow into place.
  useLayoutEffect(() => {
    const el = img.current;
    if (!el) return;
    const fade = backdrop.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 150 : 320, easing: "ease-out" });
    const grow = reduced
      ? el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 })
      : el.animate([thumbFrame(box, origin.getBoundingClientRect()), OPEN_FRAME], { duration: 460, easing: EASE_OPEN });
    return () => {
      fade?.cancel();
      grow.cancel();
    };
    // Runs once on mount; box changes later (resize) shouldn't replay the opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close: shrink back into wherever the thumbnail is now (the page may have scrolled).
  const close = useCallback(() => {
    const el = img.current;
    if (!el || closing.current) return;
    closing.current = true;
    const rect = origin.getBoundingClientRect();
    const onScreen = rect.bottom > 0 && rect.top < window.innerHeight && rect.width > 0;
    const duration = reduced ? 150 : 340;
    backdrop.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: "ease-in", fill: "forwards" });
    const anim =
      reduced || !onScreen
        ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: "forwards" })
        : el.animate([OPEN_FRAME, thumbFrame(box, rect)], { duration, easing: EASE_CLOSE, fill: "forwards" });
    anim.onfinish = onClosed;
  }, [box, origin, reduced, onClosed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onResize = () => setBox(finalBox(natural.width, natural.height, maxScale, !!toolbar));
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [close, natural.width, natural.height, maxScale, toolbar]);

  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal aria-label="Image preview">
      <div ref={backdrop} className="absolute inset-0 bg-[#171717]/80" onClick={close} />
      {/* eslint-disable-next-line @next/next/no-img-element -- signed private URL, already loaded as the thumbnail */}
      <img
        ref={img}
        src={src}
        alt={alt}
        onClick={close}
        className="absolute cursor-zoom-out select-none"
        style={{
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          borderRadius: FULL_RADIUS,
          transformOrigin: "center center",
          willChange: "transform, clip-path",
          ...imageStyle,
        }}
        draggable={false}
      />
      {toolbar && <div className="np-modal-in absolute inset-x-0 bottom-6 flex justify-center px-4">{toolbar}</div>}
      <button
        onClick={close}
        aria-label="Close preview"
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[18px] text-white/90 hover:bg-white/20 cursor-pointer"
      >
        ×
      </button>
    </div>,
    document.body,
  );
}
