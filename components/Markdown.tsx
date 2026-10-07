"use client";

import "katex/dist/katex.min.css";
import { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { normalizeMath } from "@/lib/mathText";
import type { Source } from "@/lib/types";
import { Diagram } from "./Diagram";

const isMermaid = (className?: string) => /\blanguage-mermaid\b/.test(className ?? "");

/** Turns [1] / [1, 2] markers into links to the matching sources (not \sqrt[3] or real links). */
function linkCitations(md: string, sources?: Source[]) {
  if (!sources?.length) return md;
  const known = new Set(sources.map((s) => s.n));
  return md.replace(/(?<!\\sqrt)\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g, (m, nums: string) => {
    const list = nums.split(/\s*,\s*/).map(Number);
    return list.every((n) => known.has(n)) ? list.map((n) => `[${n}](#cite-${n})`).join("") : m;
  });
}

export function Markdown({
  text,
  className = "",
  streaming,
  citations,
}: {
  text: string;
  className?: string;
  streaming?: boolean;
  /** Sources the text may cite as [n]; matching markers render as source chips. */
  citations?: Source[];
}) {
  // Memoized: a new components object on every render makes React remount custom
  // blocks (diagrams flickered on each keystroke in the thread composer).
  const components = useMemo<Components>(
    () => ({
    a({ href, children }) {
      const cite = href?.startsWith("#cite-") ? citations?.find((s) => `#cite-${s.n}` === href) : undefined;
      if (cite)
        return (
          <a href={cite.url} target="_blank" rel="noreferrer" title={cite.title} className="np-cite">
            {cite.n}
          </a>
        );
      return (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      );
    },
    // ```mermaid blocks become rendered diagrams; everything else stays a code block.
    pre({ children, node }) {
      const child = node?.children[0];
      const cls = child && "properties" in child ? child.properties.className : undefined;
      if (Array.isArray(cls) && cls.includes("language-mermaid")) return <>{children}</>;
      return <pre>{children}</pre>;
    },
    code({ className: cls, children }) {
      if (isMermaid(cls)) return <Diagram code={String(children).trim()} streaming={streaming} />;
      return <code className={cls}>{children}</code>;
    },
    }),
    [citations, streaming],
  );
  return (
    // ph-no-capture: lesson and answer text stays out of click analytics.
    <div className={`ph-no-capture prose-np ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        // throwOnError: a formula KaTeX can't parse shows as red source instead of breaking the answer.
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={components}
      >
        {normalizeMath(linkCitations(text, citations))}
      </ReactMarkdown>
    </div>
  );
}
