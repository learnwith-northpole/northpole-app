"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Variant = "primary" | "secondary" | "ghost" | "quiet";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white border border-accent hover:bg-[#0f2e26] disabled:opacity-50",
  secondary: "bg-surface text-ink border border-line hover:border-[#cfccc3] disabled:opacity-50",
  ghost: "text-ink border border-transparent hover:bg-[#efede7] disabled:opacity-50",
  quiet: "text-muted border border-transparent hover:text-ink disabled:opacity-50",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: React.ComponentProps<"button"> & { variant?: Variant; size?: "sm" | "md" }) {
  const sz = size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-4 text-sm";
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[6px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed ${sz} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2 text-ink ${className}`}>
      <Image
        src="/icon-logo.svg"
        alt="NorthPole logo"
        width={22}
        height={22}
        className="h-[22px] w-[22px] shrink-0"
        priority
      />
      <span className="font-serif text-[17px] font-semibold tracking-tight">NorthPole</span>
    </Link>
  );
}

export function Label({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`text-[11px] font-medium uppercase tracking-[0.08em] text-muted ${className}`}>{children}</div>;
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent ${className}`}
      aria-hidden
    />
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-[6px] border border-[#e8cfcb] bg-[#fbf3f2] px-3 py-2 text-sm text-error">
      {message}
      {onRetry && (
        <button onClick={onRetry} className="ml-2 underline underline-offset-2 cursor-pointer">
          Retry
        </button>
      )}
    </div>
  );
}

let statusCache: Promise<{ demo: boolean; missing?: string[]; error?: string }> | null = null;

/** Shown when no Gemini key is configured, or a configured model doesn't exist. */
export function StatusBanner() {
  const [s, setS] = useState<{ demo: boolean; missing?: string[]; error?: string } | null>(null);
  useEffect(() => {
    statusCache ??= api("/api/status");
    statusCache.then(setS).catch(() => undefined);
  }, []);
  if (!s) return null;
  if (s.demo)
    return (
      <div className="border-b border-line bg-[#f4efe4] px-4 py-1.5 text-[13px] text-warning">
        Demo mode - responses are placeholders. Add <code className="font-mono">GEMINI_API_KEY</code> to{" "}
        <code className="font-mono">.env.local</code> and restart to learn for real.
      </div>
    );
  if (s.missing?.length || s.error)
    return (
      <div className="border-b border-line bg-[#fbf3f2] px-4 py-1.5 text-[13px] text-error">
        {s.error
          ? `Couldn't reach Gemini: ${s.error}`
          : `Configured model not available: ${s.missing!.join(", ")}. Set NORTHPOLE_MODEL_* in .env.local.`}
      </div>
    );
  return null;
}
