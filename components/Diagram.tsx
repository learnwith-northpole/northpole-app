"use client";

import { useEffect, useId, useState } from "react";
import type { Mermaid } from "mermaid";

// Renders ```mermaid blocks the model writes into explanations. Mermaid is
// large, so it's only loaded the first time a diagram appears. "strict"
// security escapes any HTML in labels, since the diagram code comes from an LLM.

let loader: Promise<Mermaid> | null = null;

function loadMermaid() {
  loader ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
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

export function Diagram({ code, streaming }: { code: string; streaming?: boolean }) {
  const id = `np-diagram-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [result, setResult] = useState<{ code: string; svg: string | null } | null>(null);

  useEffect(() => {
    if (streaming) return;
    let cancelled = false;
    loadMermaid()
      .then(async (mermaid) => {
        const valid = await mermaid.parse(code, { suppressErrors: true });
        const svg = valid ? (await mermaid.render(id, code)).svg : null;
        if (!cancelled) setResult({ code, svg });
      })
      .catch(() => !cancelled && setResult({ code, svg: null }));
    return () => {
      cancelled = true;
    };
  }, [code, streaming, id]);

  const done = result?.code === code;
  if (streaming || !done) {
    return (
      <div className="my-5 flex h-28 items-center justify-center rounded-[6px] border border-dashed border-line text-[12.5px] text-muted">
        Drawing diagram…
      </div>
    );
  }
  // A diagram the model got wrong is dropped quietly; the text still explains the idea.
  if (!result.svg) return null;
  return (
    <figure
      className="my-5 flex justify-center overflow-x-auto rounded-[6px] border border-line bg-surface px-4 py-5 [&_svg]:h-auto [&_svg]:max-w-full"
      role="img"
      aria-label="Diagram"
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  );
}
