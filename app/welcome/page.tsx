import type { Metadata } from "next";
import Link from "next/link";
import { HeroSequence } from "@/components/landing/HeroSequence";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { ProductPreview } from "@/components/landing/ProductPreview";
import { Wordmark } from "@/components/ui";
import { BASE_OPEN_GRAPH, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";

// The landing page. proxy.ts serves it at "/" to signed-out visitors (signed-in
// learners get their dashboard at the same URL), so "/" is the canonical home.

export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME} · Learn anything as a structured course with AI` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { ...BASE_OPEN_GRAPH, title: `${SITE_NAME} · ${SITE_TAGLINE}`, description: SITE_DESCRIPTION, url: "/" },
};

const FAQ: [string, string][] = [
  ["Is NorthPole free?", "Yes - NorthPole is free during early access. AI image generation (@polaroid) has a small daily limit per account."],
  [
    "Can AI create a course for me?",
    "Yes - that's what NorthPole does. Tell it what you want to learn and your level, and it builds a structured course: a roadmap of topics, each broken into concepts it teaches one at a time, with real sources, diagrams and review built in. You can edit the roadmap before you start.",
  ],
  [
    "How is this different from asking ChatGPT or Gemini?",
    "A chat is one long scroll: answers get buried and nothing comes back to you. NorthPole keeps your learning as a structure - a roadmap, one page per topic, one concept at a time, questions filed under the concept they're about - and it brings concepts back for review before you forget them.",
  ],
  [
    "Where do the explanations come from?",
    "From AI models, grounded in real sources: explanations cite the Wikipedia articles they draw on, and diagrams of real things come with accurate figures from Wikimedia Commons. When the model is unsure of a fact, it's told to say so.",
  ],
  ["Can I change the course NorthPole makes?", "Always. Your roadmap starts as a draft: rename topics, drag them into a new order, add or remove them - before you start and at any time after."],
  ["What can I learn with it?", "Anything you'd learn from a book or a teacher - physics, biology, programming, finance, a new business. Describe your goal in your own words and the course is shaped around it."],
  ["Is my learning private?", "Yes. Your courses, questions and uploaded images are private to your account."],
  ["Does it work on my phone?", "Yes. NorthPole runs in any modern browser, on desktop or mobile - nothing to install."],
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ],
};

const SIGNUP = "/login?mode=signup";

function Cta({ children = "Start learning - it's free", className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <Link
      href={SIGNUP}
      className={`inline-flex h-11 items-center justify-center rounded-[6px] bg-accent px-5 text-[15px] font-medium text-white transition-colors hover:bg-[#0f2e26] ${className}`}
    >
      {children}
    </Link>
  );
}

function SectionHead({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="max-w-2xl">
      <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-accent">{eyebrow}</div>
      <h2 className="mt-3 font-serif text-[32px] font-semibold leading-[1.15] tracking-tight md:text-[40px]">{title}</h2>
      {intro && <p className="mt-4 text-[16.5px] leading-relaxed text-muted">{intro}</p>}
    </div>
  );
}

export default function Landing() {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <script
        type="application/ld+json"
        // Static, server-built object (no user input). "<" escaped per Next's JSON-LD guidance.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <LandingHeader />

      <main>
        {/* Scroll-driven introduction: brand → symbol → knowledge system → proposition */}
        <HeroSequence />

        {/* The learning experience */}
        <section className="mx-auto max-w-6xl px-5 py-20 md:px-8 md:py-24">
          <SectionHead
            eyebrow="The learning experience"
            title="One concept at a time. Every question in its place."
            intro="Your roadmap on the left, the concept you're learning in the middle - with cited sources and a diagram - and your questions in threads beside it. Progress shows what you've learned and what you've skipped."
          />
          <div className="mt-12">
            <ProductPreview />
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Cta />
            <span className="text-[13px] text-muted">Free during early access · No credit card · Works in your browser</span>
          </div>
        </section>

        {/* Problem */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20 md:px-8">
            <SectionHead
              eyebrow="The problem"
              title="AI chats are great at answers. Terrible at learning."
              intro="Learning something new is a structure: ideas build on each other, branch, and need revisiting. A chat window flattens all of it into one scroll."
            />
            <div className="mt-12 grid gap-8 md:grid-cols-3">
              {[
                ["One endless scroll", "Three days later, you can't find where that important explanation was - so you ask again, and get a different answer."],
                ["Follow-ups bury the lesson", "Every side question pushes the main thread further up. By the fourth tangent, you've lost the plan."],
                ["Nothing comes back to you", "You read it, you nod, you forget it. A chat never checks what you actually remember."],
              ].map(([t, d]) => (
                <div key={t} className="border-l-2 border-amber pl-5">
                  <h3 className="font-serif text-[20px] font-semibold">{t}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:px-8">
          <SectionHead eyebrow="How it works" title="Create a learning roadmap with AI - then actually learn it." />
          <ol className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              ["Describe what you want to learn", "Name a subject, or explain your goal in your own words - what it's for, what to focus on, what to skip. Pick your level."],
              ["Shape your roadmap", "NorthPole drafts a path of topics. Rename them, drag them into order, add or remove - it's yours before you start."],
              ["Learn one concept at a time", "Short explanations with cited sources, diagrams and videos. Ask questions in threads that stay attached to the concept."],
              ["Remember it", "Every concept becomes a recall card. NorthPole grades your answers and adds practice exactly where you're weak."],
            ].map(([t, d], i) => (
              <li key={t} className="rounded-[10px] border border-line bg-surface p-6">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-light font-serif text-[15px] font-semibold text-accent">{i + 1}</div>
                <h3 className="mt-4 text-[16.5px] font-semibold">{t}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-16 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:px-8">
            <SectionHead eyebrow="Features" title="Everything a good teacher does - and keeps track of." />
            <div className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
              {[
                ["Roadmaps you control", "A course is a roadmap of topics, each broken into single concepts. Edit it any time; drag to reorder.", "⇅"],
                ["Threads, not a scroll", "Questions live under the concept they're about, each in its own thread. Cross-topic questions become connections.", "≡"],
                ["Real sources, real figures", "Explanations cite the Wikipedia articles they use. Videos and accurate figures sit right beside the lesson.", "❝"],
                ["Diagrams and @polaroid", "Concepts come with diagrams you can enlarge and download. Type @polaroid to illustrate an idea in your thread.", "◐"],
                ["Review that adapts", "Answer in your own words; NorthPole grades 1–5 and adds practice cards for what you missed, spaced so it sticks.", "↻"],
                ["Level up when you're ready", "Finished a beginner course? Move to intermediate - built from what you learned and where you struggled.", "↗"],
              ].map(([t, d, icon]) => (
                <div key={t}>
                  <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-line bg-bg text-[18px] text-accent" aria-hidden>
                    {icon}
                  </div>
                  <h3 className="mt-4 font-serif text-[20px] font-semibold">{t}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Comparison */}
        <section className="mx-auto max-w-6xl px-5 py-20 md:px-8">
          <SectionHead eyebrow="Why NorthPole" title="NorthPole vs. ChatGPT for learning." />
          <div className="mt-10 overflow-x-auto rounded-[10px] border border-line bg-surface">
            <table className="w-full min-w-[560px] text-left text-[14.5px]">
              <thead>
                <tr className="border-b border-line text-[12px] uppercase tracking-[0.08em] text-muted">
                  <th className="px-5 py-3 font-medium" scope="col" />
                  <th className="px-5 py-3 font-medium" scope="col">
                    AI chat
                  </th>
                  <th className="px-5 py-3 font-medium text-accent" scope="col">
                    NorthPole
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Structure", "One long conversation", "Roadmap → topics → concepts"],
                  ["Follow-up questions", "Buried in the scroll", "Threads attached to each concept"],
                  ["Sources", "Rarely, hard to check", "Cited Wikipedia sources, real figures"],
                  ["Remembering", "Nothing comes back", "Spaced review, graded, with extra practice"],
                  ["Progress", "None", "Learned, skipped, and what's next"],
                  ["Going deeper", "Start a new chat", "Level up from what you already learned"],
                ].map(([row, chat, np]) => (
                  <tr key={row} className="border-b border-line last:border-0">
                    <th scope="row" className="px-5 py-3.5 font-medium">
                      {row}
                    </th>
                    <td className="px-5 py-3.5 text-muted">{chat}</td>
                    <td className="px-5 py-3.5">
                      <span className="mr-1.5 text-success" aria-hidden>
                        ✓
                      </span>
                      {np}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Who it's for */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20 md:px-8">
            <SectionHead eyebrow="Who it's for" title="For anyone learning something hard, on their own." />
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                ["Students", "Working through a tough subject before exams - one concept at a time, with review built in.", ["Wave optics", "Developmental biology"]],
                ["Career switchers", "Learning a new field for a new role, shaped around exactly what the job needs.", ["Docker fundamentals", "Financial modelling"]],
                ["Curious minds", "Finally understanding the thing you keep reading about - properly, not in fragments.", ["How memecoin trading works", "Airbnb arbitrage"]],
              ].map(([t, d, examples]) => (
                <div key={t as string} className="rounded-[10px] border border-line bg-bg p-6">
                  <h3 className="font-serif text-[20px] font-semibold">{t}</h3>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{d}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {(examples as string[]).map((e) => (
                      <span key={e} className="rounded-[4px] border border-line bg-surface px-2 py-0.5 text-[12px] text-ink/80">
                        {e}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-20 md:px-8">
          <SectionHead eyebrow="FAQ" title="Questions, answered." />
          <div className="mt-10 border-t border-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group border-b border-line py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[16.5px] font-medium">
                  {q}
                  <span className="mt-0.5 text-[18px] leading-none text-muted transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-5 pb-20 md:px-8">
          <div className="mx-auto max-w-6xl rounded-[14px] bg-accent px-6 py-14 text-center text-white md:py-16">
            <h2 className="font-serif text-[30px] font-semibold leading-tight md:text-[40px]">Your next subject deserves a map.</h2>
            <p className="mx-auto mt-3 max-w-xl text-[16px] leading-relaxed text-white/75">{SITE_TAGLINE}</p>
            <Link
              href={SIGNUP}
              className="mt-8 inline-flex h-11 items-center justify-center rounded-[6px] bg-white px-5 text-[15px] font-medium text-accent transition-colors hover:bg-accent-light"
            >
              Start learning - it&apos;s free
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 py-8 text-[13px] text-muted md:flex-row md:items-center md:px-8">
          <div className="flex items-center gap-3">
            <Wordmark />
            <span>{SITE_TAGLINE}</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-ink">
              Sign in
            </Link>
            <Link href={SIGNUP} className="hover:text-ink">
              Create an account
            </Link>
            <span>© {new Date().getFullYear()} NorthPole</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
