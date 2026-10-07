"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Mermaid } from "mermaid";
import { Lightbox } from "./Lightbox";
import { track } from "@/lib/analytics";

// Renders ```mermaid blocks the model writes into explanations and answers.
// Click to enlarge (same lightbox as photos) and download as PNG.
//
// - Mermaid is large, so it's only loaded the first time a diagram appears.
// - "strict" security escapes any HTML in labels, since the code comes from an LLM.
// - Labels are plain SVG text (htmlLabels: false): HTML labels use <foreignObject>,
//   which makes browsers refuse to export the drawing to PNG.
// - Rendered SVGs are cached by source, so re-renders (e.g. typing in a thread)
//   reuse the drawing instead of flashing a placeholder.

let loader: Promise<Mermaid> | null = null;
const rendered = new Map<string, string | null>();

function loadMermaid() {
  loader ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
      // Design language (spec §13): forest green for structure, warm neutrals elsewhere.
      themeVariables: {
        fontSize: "14px",
        primaryColor: "#DDE8E1",
        primaryTextColor: "#171717",
        primaryBorderColor: "#173F35",
        secondaryColor: "#F7F6F2",
        secondaryBorderColor: "#E4E2DC",
        tertiaryColor: "#FFFFFF",
        tertiaryBorderColor: "#E4E2DC",
        lineColor: "#6B6B67",
        textColor: "#171717",
        noteBkgColor: "#F7F6F2",
        noteBorderColor: "#C58A32",
        edgeLabelBackground: "#FFFFFF",
      },
    });
    return mermaid;
  });
  return loader;
}

/** A self-contained SVG with explicit pixel size (Mermaid's output is width="100%"). */
function standalone(svg: string) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const el = doc.documentElement;
  const [, , vw, vh] = (el.getAttribute("viewBox") ?? "0 0 800 600").split(/[\s,]+/).map(Number);
  const width = Math.ceil(vw || 800);
  const height = Math.ceil(vh || 600);
  el.setAttribute("width", String(width));
  el.setAttribute("height", String(height));
  el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  el.removeAttribute("style");
  return { markup: new XMLSerializer().serializeToString(el), width, height };
}

const PAD = 24;

/** Alt text from the diagram's own node labels, e.g. "Diagram: Trader buys token → Price rises". */
function describe(code: string) {
  const labels = [...code.matchAll(/[[({]+([^\]){}]+)[\]})]+/g)].map((m) => m[1].replace(/["']/g, "").trim()).filter(Boolean);
  const unique = [...new Set(labels)].slice(0, 6);
  return unique.length ? `Diagram: ${unique.join(" → ")}` : "Diagram illustrating the concept";
}

async function exportPng(markup: string, width: number, height: number, background: string | null): Promise<Blob> {
  const scale = Math.min(4, Math.max(2, 2400 / width)); // crisp text, sane file size
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((width + PAD * 2) * scale);
    canvas.height = Math.round((height + PAD * 2) * scale);
    const ctx = canvas.getContext("2d")!;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, PAD * scale, PAD * scale, width * scale, height * scale);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Diagram({ code, streaming }: { code: string; streaming?: boolean }) {
  const id = `np-diagram-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [result, setResult] = useState<{ code: string; svg: string | null } | null>(null);
  const [open, setOpen] = useState<{ src: string; width: number; height: number; markup: string; origin: HTMLElement } | null>(null);
  const figure = useRef<HTMLElement>(null);

  useEffect(() => {
    if (streaming || rendered.has(code)) return;
    let cancelled = false;
    loadMermaid()
      .then(async (mermaid) => {
        const valid = await mermaid.parse(code, { suppressErrors: true });
        const svg = valid ? (await mermaid.render(id, code)).svg : null;
        rendered.set(code, svg);
        if (!cancelled) setResult({ code, svg });
      })
      .catch(() => {
        rendered.set(code, null);
        if (!cancelled) setResult({ code, svg: null });
      });
    return () => {
      cancelled = true;
    };
  }, [code, streaming, id]);

  const svg = rendered.has(code) ? rendered.get(code)! : result?.code === code ? result.svg : undefined;

  if (svg === undefined || (streaming && !rendered.has(code))) {
    return (
      <div className="my-5 flex h-28 items-center justify-center rounded-[6px] border border-dashed border-line text-[12.5px] text-muted">
        Drawing diagram…
      </div>
    );
  }
  // A diagram the model got wrong is dropped quietly; the text still explains the idea.
  if (!svg) return null;

  function enlarge() {
    track("diagram_enlarged");
    const origin = figure.current?.querySelector("svg");
    if (!origin || !svg) return;
    const { markup, width, height } = standalone(svg);
    const src = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
    setOpen({ src, width, height, markup, origin: origin as unknown as HTMLElement });
  }

  return (
    <>
      <figure
        ref={figure}
        role="button"
        tabIndex={0}
        aria-label={`${describe(code)} (click to enlarge)`}
        title="Click to enlarge"
        onClick={enlarge}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), enlarge())}
        className={`group relative my-5 flex cursor-zoom-in justify-center overflow-x-auto rounded-[6px] border border-line bg-surface px-4 py-5 transition-colors hover:border-accent/40 [&_svg]:h-auto [&_svg]:max-w-full ${
          open ? "[&_svg]:invisible" : ""
        }`}
      >
        <div className="contents" dangerouslySetInnerHTML={{ __html: svg }} />
        <span className="pointer-events-none absolute right-2 top-2 flex items-center gap-1 rounded-[4px] bg-surface/90 px-1.5 py-0.5 text-[11px] text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          ⤢ Enlarge
        </span>
      </figure>
      {open && (
        <DiagramLightbox
          {...open}
          alt={describe(code)}
          onClosed={() => {
            URL.revokeObjectURL(open.src);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

type Background = "transparent" | "white";

const CHECKER = "repeating-conic-gradient(#e9e7e1 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px";

function DiagramLightbox({
  alt,
  src,
  width,
  height,
  markup,
  origin,
  onClosed,
}: {
  src: string;
  width: number;
  height: number;
  markup: string;
  origin: HTMLElement;
  alt: string;
  onClosed: () => void;
}) {
  const [bg, setBg] = useState<Background>("white");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const blob = await exportPng(markup, width, height, bg === "white" ? "#FFFFFF" : null);
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      download(blob, `northpole-diagram-${stamp}.png`);
      track("diagram_downloaded", { background: bg });
    } catch {
      setError("Couldn't create the PNG in this browser.");
    } finally {
      setBusy(false);
    }
  }

  const option = (value: Background, label: string, swatch: string) => (
    <button
      key={value}
      type="button"
      role="radio"
      aria-checked={bg === value}
      onClick={() => setBg(value)}
      className={`flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 cursor-pointer ${bg === value ? "bg-white/15 text-white" : "text-white/65 hover:text-white"}`}
    >
      <span className="h-3.5 w-3.5 rounded-[3px] border border-white/30" style={{ background: swatch }} aria-hidden />
      {label}
    </button>
  );

  return (
    <Lightbox
      src={src}
      alt={alt}
      natural={{ width, height }}
      origin={origin}
      onClosed={onClosed}
      maxScale={2.5}
      // Live preview of the chosen PNG background.
      imageStyle={{ background: bg === "white" ? "#FFFFFF" : CHECKER, padding: 16, boxSizing: "border-box" }}
      toolbar={
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-white/10 bg-[#171717]/90 p-1.5 text-[13px] text-white shadow-lg">
          <span className="pl-2 text-white/50">Background</span>
          <div role="radiogroup" aria-label="PNG background" className="flex">
            {option("transparent", "Transparent", CHECKER)}
            {option("white", "White", "#FFFFFF")}
          </div>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="rounded-[6px] bg-accent px-3 py-1.5 font-medium text-white hover:bg-[#1f5446] disabled:opacity-60 cursor-pointer"
          >
            {busy ? "Preparing…" : "Download PNG"}
          </button>
          {error && <span className="pr-2 text-[12px] text-[#f0b4ae]">{error}</span>}
        </div>
      }
    />
  );
}
