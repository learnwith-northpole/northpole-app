// A static, HTML-rendered replica of a NorthPole course page for the landing
// page: always sharp, no screenshots to keep in sync, and in the app's own
// design language. Purely illustrative - hidden from screen readers in favour
// of a single description.

const TOPICS: [string, "done" | "current" | "next"][] = [
  ["Nature of Light", "done"],
  ["Geometric Optics", "done"],
  ["Wave Optics", "current"],
  ["Polarisation", "next"],
  ["Lasers", "next"],
  ["Fibre Optics", "next"],
];

const SCOPES: [string, "done" | "current" | "skipped" | "next"][] = [
  ["Superposition", "done"],
  ["Interference of light", "current"],
  ["Diffraction", "next"],
  ["Coherence", "skipped"],
  ["Thin films", "next"],
];

export function ProductPreview() {
  return (
    <figure
      className="overflow-hidden rounded-[12px] border border-line bg-surface shadow-[0_24px_60px_rgba(23,23,23,0.10)]"
      aria-label="Preview of a NorthPole course: a Photonics roadmap in the sidebar, the concept 'Interference of light' explained with a cited source and a diagram, and a question thread beside it."
    >
      <div aria-hidden className="select-none">
        {/* Window bar */}
        <div className="flex items-center gap-2 border-b border-line bg-[#fbfaf7] px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e4e2dc]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#e4e2dc]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#e4e2dc]" />
          <span className="ml-3 rounded-[4px] bg-bg px-2.5 py-0.5 text-[11px] text-muted">northpole · Photonics</span>
        </div>

        <div className="flex text-left">
          {/* Sidebar roadmap */}
          <div className="hidden w-[190px] shrink-0 border-r border-line bg-bg px-3 py-4 md:block">
            <div className="px-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Photonics</div>
            <ol className="mt-2 flex flex-col">
              {TOPICS.map(([t, s], i) => (
                <li
                  key={t}
                  className={`flex items-baseline gap-2 rounded-[6px] px-2 py-1.5 text-[12px] ${
                    s === "current" ? "bg-accent-light/60 font-medium text-accent" : s === "done" ? "text-muted" : "text-[#8d8c86]"
                  }`}
                >
                  <span className="w-3 text-center text-[10px]">{s === "done" ? <span className="text-success">✓</span> : s === "current" ? "→" : "○"}</span>
                  <span className="tabular-nums text-[10px] opacity-60">{String(i + 1).padStart(2, "0")}</span>
                  {t}
                </li>
              ))}
            </ol>
          </div>

          {/* Topic page */}
          <div className="min-w-0 flex-1">
            <div className="border-b border-line px-5 pb-3 pt-4">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Topic 03 of 6 · Photonics</div>
              <div className="mt-1 font-serif text-[22px] font-semibold leading-tight">Wave Optics</div>
              <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px]">
                {SCOPES.map(([t, s], i) => (
                  <span key={t} className="flex items-center">
                    {i > 0 && <span className={`mr-1 h-px w-3 ${s === "next" ? "bg-line" : "bg-success/40"}`} />}
                    <span
                      className={
                        s === "current"
                          ? "border-b border-accent font-medium text-ink"
                          : s === "done"
                            ? "text-success"
                            : s === "skipped"
                              ? "text-warning"
                              : "text-[#9a9892]"
                      }
                    >
                      {s === "done" ? "✓ " : s === "skipped" ? "↷ " : `${i + 1} `}
                      {t}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex">
              <div className="min-w-0 flex-1 px-5 py-5">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Scope 2 of 5</div>
                <div className="mt-1 font-serif text-[18px] font-semibold">Interference of light</div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-ink/85">
                  When two <b>coherent</b> light waves overlap, they add. Crest meets crest and the light brightens; crest meets trough and it cancels
                  <span className="ml-0.5 inline-block rounded-[3px] bg-accent-light px-1 align-super text-[8px] font-semibold text-accent">1</span>. Young&apos;s
                  double-slit experiment makes this visible as bright and dark fringes.
                </p>
                <MiniDiagram />
                <div className="mt-3 flex gap-2">
                  <span className="rounded-[5px] border border-line px-2 py-1 text-[11px]">Explain more</span>
                  <span className="px-2 py-1 text-[11px] text-muted">I know this</span>
                </div>
              </div>

              {/* Threads */}
              <div className="hidden w-[230px] shrink-0 border-l border-line bg-[#fbfaf7] px-4 py-4 lg:block">
                <div className="flex justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                  <span>Threads</span>
                  <span>2</span>
                </div>
                <div className="mt-3 rounded-[5px] bg-[#eeece5] px-2.5 py-1.5">
                  <div className="text-[9px] font-medium uppercase tracking-[0.08em] text-muted">You asked</div>
                  <div className="text-[11.5px] leading-snug text-ink/80">Why are the fringes equally spaced?</div>
                </div>
                <div className="mt-2 border-l-2 border-accent/70 pl-2.5">
                  <div className="text-[9px] font-medium uppercase tracking-[0.08em] text-accent">NorthPole</div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-ink/85">
                    Each bright fringe sits where the path difference grows by one more wavelength - and that step is the same across the screen.
                  </p>
                </div>
                <div className="mt-3 border-l-2 border-amber pl-2.5 text-[10.5px] leading-snug text-muted">
                  ↗ This connects to <span className="font-medium text-ink">Diffraction</span> - save as a connection
                </div>
                <div className="mt-4 rounded-[5px] border border-line bg-surface px-2.5 py-2 text-[11px] text-[#a3a19b]">@polaroid an image of…</div>
              </div>
            </div>

            {/* Progress: green learned, amber skipped */}
            <div className="flex items-center gap-3 border-t border-line px-5 py-2.5">
              <span className="text-[11px] text-muted">← Previous</span>
              <div className="flex h-[5px] flex-1 gap-[3px]">
                {["bg-accent", "bg-ink/35", "bg-line", "bg-amber", "bg-line"].map((c, i) => (
                  <span key={i} className={`flex-1 rounded-full ${c}`} />
                ))}
              </div>
              <span className="text-[11px] text-muted">
                1 learned · <span className="text-warning">1 skipped</span>
              </span>
              <span className="text-[11px] text-ink">Next →</span>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}

/** The kind of diagram NorthPole draws inline: source → two slits → fringes. */
function MiniDiagram() {
  const box = "fill-[#DDE8E1] stroke-[#173F35]";
  return (
    <svg viewBox="0 0 420 70" className="mt-3 w-full max-w-[420px] rounded-[6px] border border-line bg-surface" role="presentation">
      <defs>
        <marker id="np-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0 L8 4 L0 8 z" fill="#6B6B67" />
        </marker>
      </defs>
      <rect x="10" y="22" width="88" height="26" rx="4" className={box} strokeWidth="1" />
      <text x="54" y="39" textAnchor="middle" fontSize="10.5" fill="#171717">Coherent light</text>
      <line x1="100" y1="35" x2="128" y2="35" stroke="#6B6B67" markerEnd="url(#np-arrow)" />
      <rect x="132" y="22" width="76" height="26" rx="4" className={box} strokeWidth="1" />
      <text x="170" y="39" textAnchor="middle" fontSize="10.5" fill="#171717">Two slits</text>
      <line x1="210" y1="35" x2="238" y2="35" stroke="#6B6B67" markerEnd="url(#np-arrow)" />
      <rect x="242" y="22" width="80" height="26" rx="4" className={box} strokeWidth="1" />
      <text x="282" y="39" textAnchor="middle" fontSize="10.5" fill="#171717">Waves overlap</text>
      <line x1="324" y1="35" x2="346" y2="35" stroke="#6B6B67" markerEnd="url(#np-arrow)" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={352 + i * 9} y="16" width="5" height="38" rx="1.5" fill={i % 2 ? "#E4E2DC" : "#C58A32"} opacity={i === 3 ? 1 : 0.55 + (3 - Math.abs(3 - i)) * 0.15} />
      ))}
    </svg>
  );
}
