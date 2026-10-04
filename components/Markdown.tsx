"use client";

import "katex/dist/katex.min.css";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { normalizeMath } from "@/lib/mathText";
import { Diagram } from "./Diagram";

const isMermaid = (className?: string) => /\blanguage-mermaid\b/.test(className ?? "");

export function Markdown({ text, className = "", streaming }: { text: string; className?: string; streaming?: boolean }) {
  const components: Components = {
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
  };
  return (
    <div className={`prose-np ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        // throwOnError: a formula KaTeX can't parse shows as red source instead of breaking the answer.
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={components}
      >
        {normalizeMath(text)}
      </ReactMarkdown>
    </div>
  );
}
