"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "../ui";
import { HERO_PROGRESS_EVENT } from "./HeroSequence";

type Phase = "hidden" | "hero" | "page";

/**
 * Stays out of the way while the hero sequence plays (no navigation competing
 * for attention), appears as it completes, and turns solid once the visitor
 * scrolls past the dark hero into the page.
 */
export function LandingHeader() {
  const [phase, setPhase] = useState<Phase>("hidden");

  useEffect(() => {
    const on = (e: Event) => {
      const { p, past } = (e as CustomEvent<{ p: number; past: boolean }>).detail;
      setPhase(past ? "page" : p > 0.9 ? "hero" : "hidden");
    };
    window.addEventListener(HERO_PROGRESS_EVENT, on);
    return () => window.removeEventListener(HERO_PROGRESS_EVENT, on);
  }, []);

  const dark = phase !== "page";
  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-[opacity,background-color,border-color] duration-300 ${
        phase === "hidden" ? "pointer-events-none opacity-0" : "opacity-100"
      } ${dark ? "border-b border-transparent bg-transparent" : "border-b border-line/70 bg-bg"}`}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-8" aria-label="Main">
        <span className={dark ? "[&_span]:text-[#F7F6F2] [&_img]:brightness-0 [&_img]:invert" : ""}>
          <Wordmark />
        </span>
        <div className={`hidden items-center gap-7 text-[14px] md:flex ${dark ? "text-[#F7F6F2]/70" : "text-muted"}`}>
          <a href="#how" className={dark ? "hover:text-[#F7F6F2]" : "hover:text-ink"}>
            How it works
          </a>
          <a href="#features" className={dark ? "hover:text-[#F7F6F2]" : "hover:text-ink"}>
            Features
          </a>
          <a href="#faq" className={dark ? "hover:text-[#F7F6F2]" : "hover:text-ink"}>
            FAQ
          </a>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className={`rounded-[6px] px-3 py-2 text-[14px] font-medium ${dark ? "text-[#F7F6F2] hover:bg-white/10" : "text-ink hover:bg-[#efede7]"}`}
          >
            Sign in
          </Link>
          <Link
            href="/login?mode=signup"
            className={`rounded-[6px] px-3.5 py-2 text-[14px] font-medium ${
              dark ? "bg-[#F7F6F2] text-[#173F35] hover:bg-[#DDE8E1]" : "bg-accent text-white hover:bg-[#0f2e26]"
            }`}
          >
            Start free
          </Link>
        </div>
      </nav>
    </header>
  );
}
