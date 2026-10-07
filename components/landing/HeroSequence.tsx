"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { NorthPoleMark } from "./NorthPoleMark";

// Scroll-driven hero: Brand → symbol → knowledge system → living system →
// product proposition → release into the page.
//
// The hero is a tall section whose stage stays pinned (position: sticky) while
// the visitor scrolls through it, so scroll position drives every phase and
// the page can't move on until the sequence completes - without hijacking the
// wheel (trackpads, keyboards and assistive tech keep working). One rAF loop
// writes transforms straight to the DOM; nothing re-renders per frame.
// Reduced-motion visitors get the final composition, static.

// Background footage: "Futuristic space station orbiting Earth", Adis Resic, Pexels free license.
const VIDEO = "https://videos.pexels.com/video-files/34997864/14826864_1280_720_30fps.mp4";
const POSTER = "https://images.pexels.com/videos/34997864/pexels-photo-34997864.jpeg?auto=compress&w=1600";
const FOOTAGE_PAGE = "https://www.pexels.com/video/futuristic-space-station-orbiting-earth-34997864/";

/** The knowledge system, built ring by ring around the mark (SVG units, centre 0,0). */
const RINGS = [
  { r: 92, angle: -52, label: "COURSES", speed: 5.5 },
  { r: 142, angle: 142, label: "CONCEPTS", speed: -4.2 },
  { r: 192, angle: -148, label: "ROADMAPS", speed: 3.4 },
  { r: 242, angle: 34, label: "PROGRESS", speed: -2.8, next: true }, // amber: the "next" point
  { r: 292, angle: -96, label: "CONNECTIONS", speed: 2.2 },
  { r: 342, angle: 78, label: "YOUR KNOWLEDGE", speed: -1.6, primary: true },
];
/** Faint links between nodes once the system is alive: knowledge is interconnected. */
const LINKS: [number, number][] = [
  [0, 2],
  [1, 4],
  [3, 5],
  [2, 5],
  [0, 3],
];

// Timeline (fraction of the hero's scroll).
const T = { sweep: [0.04, 0.2], build: 0.2, ring: 0.085, alive: [0.71, 0.75], move: [0.76, 0.9], head: [0.8, 0.9], desc: [0.85, 0.93], cta: [0.89, 0.96] };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const rad = (deg: number) => (deg * Math.PI) / 180;

function useMedia(query: string, fallback: boolean) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

/** Lets the landing header know where the hero is (shows itself near the end). */
export const HERO_PROGRESS_EVENT = "np-hero-progress";

export function HeroSequence() {
  const reduced = useMedia("(prefers-reduced-motion: reduce)", false);
  const wide = useMedia("(min-width: 768px)", true);

  const root = useRef<HTMLElement>(null);
  const wordmark = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const system = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = root.current!;
    const s = svg.current!;
    const q = <E extends Element>(sel: string) => [...s.querySelectorAll<E>(sel)];
    const rings = q<SVGCircleElement>("[data-ring]");
    const nodes = q<SVGGElement>("[data-node]");
    const arms = q<SVGLineElement>("[data-arm]");
    const labels = q<SVGTextElement>("[data-label]");
    const links = q<SVGLineElement>("[data-link]");
    const [head, desc, cta] = [...content.current!.querySelectorAll<HTMLElement>("[data-reveal]")];

    let raf = 0;
    let last = performance.now();
    let clock = 0; // advances only while the system is alive, so it never jumps
    let lastP = -1;
    let lastPast = false;

    const onPointer = (e: PointerEvent) => {
      const ctm = s.getScreenCTM();
      if (!ctm) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      pointer.current = { x: pt.x, y: pt.y };
    };
    const onLeave = () => (pointer.current = null);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const rect = el.getBoundingClientRect();
      const span = Math.max(1, rect.height - window.innerHeight);
      const p = reduced ? 1 : clamp(-rect.top / span);
      const onScreen = rect.bottom > 0 && rect.top < window.innerHeight;

      const past = rect.bottom <= 64; // scrolled beyond the hero (under the header)
      if (p !== lastP || past !== lastPast) window.dispatchEvent(new CustomEvent(HERO_PROGRESS_EVENT, { detail: { p, past } }));
      lastP = p;
      lastPast = past;

      if (onScreen) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const isWide = vw >= 768;

        // PHASE 1-2: the mark sweeps across the wordmark, erasing it, and settles at centre.
        const sweep = ease(seg(p, T.sweep[0], T.sweep[1]));
        const wm = wordmark.current!;
        const markSize = mark.current!.offsetWidth;
        const gap = markSize * 0.35;
        const ww = wm.offsetWidth;
        const group = markSize + gap + ww;
        const markStart = -group / 2 + markSize / 2;
        const wordStart = -group / 2 + markSize + gap;
        const markX = markStart * (1 - sweep);
        const wordX = wordStart - sweep * ww * 0.55;
        const erased = clamp(markX - wordX, 0, ww); // the part the mark has passed over
        wm.style.transform = `translate(${wordX}px, -50%)`;
        wm.style.clipPath = `inset(-20% 0 -20% ${erased}px)`;
        wm.style.opacity = String(1 - seg(sweep, 0.55, 1));

        // PHASE 3-5: rings, then node → connector → label, one layer at a time.
        const alive = reduced ? 0 : seg(p, T.alive[0], T.alive[1]);
        clock += dt * alive;
        RINGS.forEach((ring, i) => {
          const start = T.build + i * T.ring;
          const draw = ease(seg(p, start, start + T.ring * 0.6));
          const arrive = ease(seg(p, start + T.ring * 0.4, start + T.ring * 0.8));
          const arm = seg(p, start + T.ring * 0.6, start + T.ring * 0.88);
          const show = seg(p, start + T.ring * 0.7, start + T.ring);

          // PHASE 6 (after construction): orbit, breathe, lean toward the cursor.
          const breathe = 1 + 0.01 * Math.sin(clock * 0.9 + i) * alive;
          const r = ring.r * (0.9 + 0.1 * draw) * breathe;
          const c = rings[i];
          const circumference = 2 * Math.PI * ring.r;
          c.setAttribute("r", String(r));
          c.style.strokeDasharray = String(circumference);
          c.style.strokeDashoffset = String(circumference * (1 - draw));
          c.style.opacity = String(draw * (ring.primary ? 0.75 : 0.42));

          const angle = rad(ring.angle - (1 - arrive) * 55 + clock * ring.speed);
          let nx = Math.cos(angle) * r;
          let ny = Math.sin(angle) * r;
          const ptr = pointer.current;
          if (ptr && alive > 0) {
            const dx = ptr.x - nx;
            const dy = ptr.y - ny;
            const d = Math.hypot(dx, dy);
            if (d < 140) {
              const pull = (1 - d / 140) * 12 * alive;
              nx += (dx / (d || 1)) * pull;
              ny += (dy / (d || 1)) * pull;
            }
          }
          nodes[i].setAttribute("transform", `translate(${nx} ${ny}) scale(${0.4 + 0.6 * arrive})`);
          nodes[i].style.opacity = String(arrive);

          const ux = Math.cos(angle);
          const uy = Math.sin(angle);
          const len = 34 * arm;
          arms[i].setAttribute("x1", String(nx + ux * 9));
          arms[i].setAttribute("y1", String(ny + uy * 9));
          arms[i].setAttribute("x2", String(nx + ux * (9 + len)));
          arms[i].setAttribute("y2", String(ny + uy * (9 + len)));
          arms[i].style.opacity = String(arm * 0.6);

          const lx = nx + ux * (52 + 6 * (1 - show));
          const ly = ny + uy * (52 + 6 * (1 - show));
          labels[i].setAttribute("x", String(lx));
          labels[i].setAttribute("y", String(ly + 5));
          labels[i].setAttribute("text-anchor", ux > 0.3 ? "start" : ux < -0.3 ? "end" : "middle");
          labels[i].style.opacity = String(show);
          // Keep node positions for the links below.
          nodes[i].dataset.x = String(nx);
          nodes[i].dataset.y = String(ny);
        });
        LINKS.forEach(([a, b], k) => {
          const l = links[k];
          l.setAttribute("x1", nodes[a].dataset.x!);
          l.setAttribute("y1", nodes[a].dataset.y!);
          l.setAttribute("x2", nodes[b].dataset.x!);
          l.setAttribute("y2", nodes[b].dataset.y!);
          l.style.opacity = String(alive * (0.12 + 0.14 * (0.5 + 0.5 * Math.sin(clock * 0.7 + k * 1.7))));
        });

        // PHASE 7-9: the living system moves aside; the proposition emerges from behind it.
        const move = ease(seg(p, T.move[0], T.move[1]));
        const shiftX = isWide ? move * vw * 0.24 : 0;
        const shiftY = isWide ? 0 : -move * vh * 0.2;
        const scale = isWide ? 1 - 0.1 * move : 1 - 0.4 * move;
        system.current!.style.transform = `translate(calc(-50% + ${shiftX}px), calc(-50% + ${shiftY}px)) scale(${scale})`;
        // The mark is the system's fixed point: it travels with it.
        mark.current!.style.transform = `translate(calc(-50% + ${markX + shiftX}px), calc(-50% + ${shiftY}px)) rotate(${sweep * 360}deg) scale(${scale})`;
        const reveal = (node: HTMLElement, a: number, b: number) => {
          const t = ease(seg(p, a, b));
          node.style.opacity = String(t);
          node.style.transform = `translateX(${(1 - t) * 48}px)`;
          node.style.clipPath = `inset(-10% ${(1 - t) * 100}% -10% 0)`;
          node.style.pointerEvents = t > 0.9 ? "auto" : "none";
        };
        reveal(head, T.head[0], T.head[1]);
        reveal(desc, T.desc[0], T.desc[1]);
        reveal(cta, T.cta[0], T.cta[1]);
        shade.current!.style.opacity = String(0.55 + 0.15 * move);
        hint.current!.style.opacity = String(1 - seg(p, 0, 0.03));
        skip.current!.style.opacity = String(1 - seg(p, 0.85, 0.92));
        skip.current!.style.pointerEvents = p < 0.9 ? "auto" : "none";
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [reduced]);

  /** Fast-forward through the sequence to the final composition. */
  function skipIntro() {
    const el = root.current!;
    window.scrollTo({ top: el.offsetTop + el.offsetHeight - window.innerHeight, behavior: "smooth" });
  }

  return (
    <section ref={root} aria-label="NorthPole" className="relative bg-[#07090c]" style={{ height: reduced ? "100dvh" : "560vh" }}>
      <div className="sticky top-0 h-dvh overflow-hidden text-[#F7F6F2]">
        {/* Space footage (poster only on phones, to spare mobile data) */}
        {/* eslint-disable-next-line @next/next/no-img-element -- remote poster, decorative */}
        <img src={POSTER} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
        {wide && !reduced && (
          <video src={VIDEO} poster={POSTER} autoPlay muted loop playsInline preload="auto" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div ref={shade} className="absolute inset-0 bg-[#07090c]" style={{ opacity: 0.55 }} aria-hidden />

        {/* Wordmark (phase 1-2) */}
        <div
          ref={wordmark}
          aria-hidden
          className="absolute left-1/2 top-1/2 whitespace-nowrap font-serif text-[clamp(56px,10vw,136px)] font-semibold leading-none tracking-tight"
          style={{ transform: "translate(0, -50%)" }}
        >
          NorthPole
        </div>

        {/* The system: rings, nodes, connectors, labels - with the mark at its centre */}
        <div
          ref={system}
          className="absolute left-1/2 top-1/2 aspect-square"
          style={{ width: "min(86vh, 92vw)", transform: "translate(-50%, -50%)" }}
        >
          <svg ref={svg} viewBox="-500 -500 1000 1000" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {LINKS.map(([a, b]) => (
              <line key={`${a}-${b}`} data-link stroke="#DDE8E1" strokeWidth="1" strokeDasharray="3 5" style={{ opacity: 0 }} />
            ))}
            {RINGS.map((ring) => (
              <circle
                key={ring.label}
                data-ring
                cx="0"
                cy="0"
                r={ring.r}
                fill="none"
                stroke={ring.primary ? "#DDE8E1" : "#F7F6F2"}
                strokeWidth={ring.primary ? 1.6 : 1}
                transform="rotate(-90)"
                style={{ opacity: 0 }}
              />
            ))}
            {RINGS.map((ring) => (
              <g key={ring.label}>
                <line data-arm stroke="#F7F6F2" strokeWidth="1" style={{ opacity: 0 }} />
                <g data-node style={{ opacity: 0 }}>
                  <circle r={ring.next ? 18 : 15} fill={ring.next ? "#C58A32" : "#DDE8E1"} opacity="0.18" />
                  <circle r={ring.primary ? 8.5 : 7} fill={ring.next ? "#C58A32" : ring.primary ? "#F7F6F2" : "#DDE8E1"} />
                </g>
                <text
                  data-label
                  fill={ring.next ? "#E3B26A" : "#F7F6F2"}
                  fontSize={ring.primary ? 17 : 14}
                  fontWeight={ring.primary ? 600 : 500}
                  letterSpacing="2.2"
                  style={{ opacity: 0, fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif" }}
                >
                  {ring.label}
                </text>
              </g>
            ))}
          </svg>
        </div>

        {/* The mark: on the wordmark first, then the fixed point at the system's centre */}
        <div
          ref={mark}
          className="absolute left-1/2 top-1/2 w-[clamp(52px,7vw,92px)] text-[#F7F6F2] drop-shadow-[0_0_24px_rgba(221,232,225,0.35)]"
          style={{ transform: "translate(-50%, -50%)" }}
        >
          <NorthPoleMark title="NorthPole" className="h-auto w-full" />
        </div>

        {/* The proposition (phase 8-9) */}
        <div
          ref={content}
          className="absolute inset-x-0 bottom-0 px-5 pb-10 md:inset-y-0 md:left-[6vw] md:right-auto md:flex md:max-w-[min(600px,44vw)] md:flex-col md:justify-center md:px-0 md:pb-0"
        >
          <h1 data-reveal className="font-serif text-[36px] font-semibold leading-[1.06] tracking-tight md:text-[clamp(40px,4.2vw,60px)]" style={{ opacity: 0 }}>
            AI conversations disappear.
            <br />
            <span className="text-[#BFD5C8]">Knowledge shouldn&apos;t.</span>
            {/* Part of the heading for search: what NorthPole is, in the words people search with. */}
            <span className="mt-4 block font-sans text-[15px] font-medium uppercase leading-snug tracking-[0.08em] text-[#F7F6F2]/60 md:text-[16px]">
              Learn anything as a structured course, with an AI-built roadmap
            </span>
          </h1>
          <p data-reveal className="mt-5 text-[16px] leading-relaxed text-[#F7F6F2]/75 md:text-[18px]" style={{ opacity: 0 }}>
            Tell NorthPole what you want to learn. It drafts a roadmap you can edit, teaches one concept at a time with real sources, keeps every question in
            its place - and brings back what you&apos;re about to forget.
          </p>
          <div data-reveal className="mt-7 flex flex-wrap gap-3" style={{ opacity: 0 }}>
            <Link
              href="/login?mode=signup"
              className="inline-flex h-11 items-center justify-center rounded-[6px] bg-[#F7F6F2] px-5 text-[15px] font-medium text-[#173F35] transition-colors hover:bg-[#DDE8E1]"
            >
              Start learning - it&apos;s free
            </Link>
            <a
              href="#how"
              className="inline-flex h-11 items-center justify-center rounded-[6px] border border-[#F7F6F2]/30 px-5 text-[15px] font-medium text-[#F7F6F2] transition-colors hover:border-[#F7F6F2]/60"
            >
              See how it works
            </a>
          </div>
        </div>

        {/* Scroll hint (start) and skip (for returning visitors) */}
        <div ref={hint} aria-hidden className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 text-center text-[12px] tracking-[0.2em] text-[#F7F6F2]/60">
          SCROLL
          <div className="np-scroll-cue mx-auto mt-2 h-8 w-px bg-[#F7F6F2]/50" />
        </div>
        {!reduced && (
          <button
            ref={skip}
            type="button"
            onClick={skipIntro}
            className="absolute bottom-6 right-6 rounded-[6px] px-3 py-1.5 text-[12.5px] text-[#F7F6F2]/60 transition-colors hover:bg-white/10 hover:text-[#F7F6F2] cursor-pointer"
          >
            Skip intro ↓
          </button>
        )}
        <a
          href={FOOTAGE_PAGE}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 left-3 text-[10.5px] text-[#F7F6F2]/35 hover:text-[#F7F6F2]/70"
        >
          Footage: Adis Resic / Pexels
        </a>
      </div>
    </section>
  );
}
