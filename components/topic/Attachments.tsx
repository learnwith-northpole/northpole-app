"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_ATTACHMENTS, signedUrls } from "@/lib/uploads";
import { Lightbox } from "../Lightbox";

export interface Attachment {
  id: string;
  file: File;
  preview: string;
}

/** Images picked or pasted into a composer, before they're uploaded. */
export function useAttachments() {
  const [items, setItems] = useState<Attachment[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Release the preview blob URLs when the composer goes away.
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  useEffect(() => () => latest.current.forEach((a) => URL.revokeObjectURL(a.preview)), []);

  function add(files: Iterable<File>) {
    const images = [...files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setError(null);
    setItems((cur) => {
      const room = MAX_ATTACHMENTS - cur.length;
      if (images.length > room) setError(`Up to ${MAX_ATTACHMENTS} images per question.`);
      return [...cur, ...images.slice(0, Math.max(0, room)).map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))];
    });
  }

  function remove(id: string) {
    setItems((cur) => {
      const gone = cur.find((a) => a.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return cur.filter((a) => a.id !== id);
    });
  }

  /** Hands the files over (e.g. to upload) and empties the composer. Previews stay valid until unmount. */
  function take() {
    const files = items.map((a) => a.file);
    const previews = items.map((a) => a.preview);
    setItems([]);
    setError(null);
    return { files, previews };
  }

  /** Paste images straight from the clipboard (e.g. a screenshot). */
  function onPaste(e: React.ClipboardEvent) {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      add(files);
    }
  }

  return { items, error, add, remove, take, onPaste, full: items.length >= MAX_ATTACHMENTS };
}

export function AttachButton({ onFiles, disabled, small }: { onFiles: (files: FileList) => void; disabled?: boolean; small?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label="Attach images"
        title="Attach images (or paste a screenshot)"
        className={`flex shrink-0 items-center justify-center rounded-[6px] text-muted hover:bg-[#efede7] hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default ${
          small ? "h-8 w-8" : "h-7 w-7"
        }`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 16-5-5L6 20" />
        </svg>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** Thumbnails of images waiting to be sent, each removable. */
export function AttachmentPreviews({ items, onRemove }: { items: Attachment[]; onRemove: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((a) => (
        <div key={a.id} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={a.preview} alt={a.file.name} className="h-14 w-14 rounded-[6px] border border-line object-cover" />
          <button
            type="button"
            onClick={() => onRemove(a.id)}
            aria-label={`Remove ${a.file.name}`}
            className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-surface text-[12px] leading-none text-muted hover:text-ink cursor-pointer"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

/** Images attached to a sent question: storage paths, or local previews while sending. */
export function ThreadImages({
  paths,
  previews,
  full,
}: {
  paths?: string[];
  previews?: string[];
  /** Whole images at their own proportions (the notebook, and its printout) instead of small cropped thumbnails. */
  full?: boolean;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = (paths ?? []).join("|");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    signedUrls(key.split("|")).then(
      (u) => !cancelled && setUrls(u),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const [open, setOpen] = useState<{ index: number; src: string; alt: string; natural: { width: number; height: number }; origin: HTMLElement } | null>(null);

  const shown = previews ?? (paths ?? []).map((p) => urls[p]);
  if (!shown.length) return null;
  return (
    <div className={full ? "mt-3 flex flex-col items-start gap-3" : "mt-2 flex flex-wrap gap-2"}>
      {shown.map((src, i) =>
        src ? (
          <button
            key={i}
            type="button"
            title="Preview"
            className={`block rounded-[6px] cursor-zoom-in ${full ? "max-w-full break-inside-avoid" : ""}`}
            onClick={(e) => {
              const thumb = e.currentTarget.querySelector("img");
              if (!thumb?.naturalWidth) return;
              setOpen({
                index: i,
                src,
                alt: `Attached image ${i + 1}`,
                natural: { width: thumb.naturalWidth, height: thumb.naturalHeight },
                origin: thumb,
              });
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- signed private URL */}
            <img
              src={src}
              alt={`Attached image ${i + 1}`}
              className={`rounded-[6px] border border-line hover:border-[#cfccc3] ${
                full ? "h-auto max-h-[520px] w-auto max-w-full object-contain print:max-h-[200mm]" : "h-20 max-w-[160px] object-cover"
              } ${open?.index === i ? "invisible" : ""}`}
            />
          </button>
        ) : (
          <div key={i} className={`animate-pulse rounded-[6px] border border-line bg-[#efede7] ${full ? "h-48 w-full max-w-[420px]" : "h-20 w-20"}`} />
        ),
      )}
      {open && <Lightbox src={open.src} alt={open.alt} natural={open.natural} origin={open.origin} onClosed={() => setOpen(null)} />}
    </div>
  );
}

/**
 * True while files are being dragged anywhere over the window. Also stops the
 * browser from opening an image dropped outside a drop zone (which would
 * navigate away from the lesson).
 */
export function useWindowFileDrag() {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return dragging;
}

/** Drop target shown over the threads panel while files are dragged over the window. */
export function DropZone({
  active,
  full,
  onFiles,
  hint = "Ask about them in a new thread",
}: {
  active: boolean;
  full: boolean;
  onFiles: (files: FileList) => void;
  hint?: string;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      aria-hidden={!active}
      onDragEnter={() => setOver(true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!full) onFiles(e.dataTransfer.files);
      }}
      className={`absolute inset-2 z-20 flex flex-col items-center justify-center rounded-[8px] border-2 border-dashed text-center transition-all duration-200 ${
        active ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
      } ${over ? "scale-[0.99] border-accent bg-accent-light/90" : "border-accent/40 bg-accent-light/70"}`}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`text-accent transition-transform duration-200 ${over ? "-translate-y-0.5" : ""}`}
        aria-hidden
      >
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9.5" r="1.5" />
        <path d="m21 16-5-5L6 20" />
      </svg>
      <div className="mt-3 font-serif text-[18px] font-semibold text-accent">
        {full ? "Image limit reached" : over ? "Release to attach" : "Drop images here"}
      </div>
      <div className="mt-1 text-[12.5px] text-accent/80">
        {full ? `Remove one first - up to ${MAX_ATTACHMENTS} at a time.` : `${hint} · up to ${MAX_ATTACHMENTS}`}
      </div>
    </div>
  );
}
