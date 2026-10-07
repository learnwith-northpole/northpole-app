"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, ErrorNote, Label, Spinner } from "@/components/ui";
import { api, relativeDay } from "@/lib/client";
import { useLastPlace } from "@/lib/lastPlace";
import { track } from "@/lib/analytics";

interface DueCard {
  id: string;
  question: string;
  kind: "core" | "practice";
  focus: string;
  reps: number;
  courseId: string;
  topicId: string;
  scopeId: string;
  courseTitle: string;
  topicTitle: string;
  scopeTitle: string;
}

interface Result {
  score: number;
  right: string;
  missing: string;
  answerGuide: string;
  nextDue: string;
  practiceAdded: number;
  practiceFocus: string[];
}

const SCORE_LABEL: Record<number, string> = { 1: "No recall", 2: "Mostly wrong", 3: "Core idea, gaps", 4: "Minor gaps", 5: "Complete" };
const scoreTone = (s: number) => (s >= 4 ? "text-success" : s === 3 ? "text-warning" : "text-error");
const meterTone = (s: number) => (s >= 4 ? "bg-success" : s === 3 ? "bg-amber" : "bg-error");

/**
 * Spaced recall (spec §5.6): answer in your own words; NorthPole grades it 1-5
 * (final), SM-2 schedules the card, and weak answers add practice cards aimed
 * at what was missed.
 */
export default function ReviewPage() {
  const [cards, setCards] = useState<DueCard[] | null>(null);
  const [nextDue, setNextDue] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<{ card: DueCard; score: number }[]>([]);

  const load = useCallback(() => {
    api<{ cards: DueCard[]; nextDue: string | null }>("/api/review").then(
      (d) => {
        setCards(d.cards);
        setNextDue(d.nextDue);
        setI(0);
      },
      (e) => setError(e.message),
    );
  }, []);
  useEffect(load, [load]);

  const card = cards?.[i];

  async function check() {
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<Result>(`/api/review/${card.id}`, { body: { answer } });
      setResult(r);
      setSession((s) => [...s, { card, score: r.score }]);
      track("review_answered", { score: r.score, practice_added: r.practiceAdded, kind: card.kind });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setAnswer("");
    setResult(null);
    if (cards && i + 1 >= cards.length) load();
    else setI(i + 1);
  }

  const remaining = cards ? cards.length - i : 0;
  // Concepts answered at 3 or below this session, once each.
  const weak = [...new Map(session.filter((s) => s.score <= 3).map((s) => [s.card.scopeId, s.card])).values()];

  return (
    <AppShell dueCount={cards ? remaining : undefined}>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-5 py-10 md:px-10 md:py-14">
          <BackLink />
          <div className="mt-6 flex items-baseline justify-between">
            <Label>Review</Label>
            {cards && cards.length > 0 && (
              <span className="text-[12.5px] tabular-nums text-muted">
                {remaining} left{session.length ? ` · ${session.length} done` : ""}
              </span>
            )}
          </div>

          {!cards && !error && (
            <div className="mt-10 text-muted">
              <Spinner />
            </div>
          )}
          {error && (
            <div className="mt-6">
              <ErrorNote message={error} />
            </div>
          )}

          {cards && !card && (
            <div className="mt-6">
              <h1 className="font-serif text-[30px] font-semibold">{session.length ? "Review complete." : "Nothing due."}</h1>
              <p className="mt-2 text-[15px] text-muted">
                {nextDue ? `Your next review is ${relativeDay(nextDue)}.` : "Finishing a concept creates a recall card for it."}
              </p>
              {weak.length > 0 && (
                <div className="mt-8 rounded-[8px] border border-line border-l-[3px] border-l-amber bg-surface px-5 py-4">
                  <div className="text-[14px] font-medium">Worth revisiting</div>
                  <p className="mt-0.5 text-[13px] text-muted">
                    You found these harder today. Practice cards for them are waiting in tomorrow&apos;s review.
                  </p>
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {weak.map((c) => (
                      <li key={c.scopeId} className="flex items-baseline justify-between gap-3 text-[14px]">
                        <span className="min-w-0 truncate">
                          {c.scopeTitle} <span className="text-muted">· {c.topicTitle}</span>
                        </span>
                        <Link
                          href={`/course/${c.courseId}/${c.topicId}?scope=${c.scopeId}`}
                          className="shrink-0 text-[13px] text-accent hover:underline underline-offset-2"
                        >
                          Revisit →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Link href="/" className="mt-6 inline-block">
                <Button>Back to dashboard</Button>
              </Link>
            </div>
          )}

          {card && (
            <div className="mt-6">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                {card.kind === "practice" && (
                  <span className="rounded-[4px] bg-[#f4efe4] px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] text-warning">
                    Practice{card.focus ? ` · ${card.focus}` : ""}
                  </span>
                )}
                <span>
                  {card.courseTitle} · {card.topicTitle} · <span className="text-ink">{card.scopeTitle}</span>
                </span>
              </div>
              <h1 className="mt-3 font-serif text-[26px] leading-snug font-semibold">{card.question}</h1>

              <textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                disabled={!!result || busy}
                rows={5}
                autoFocus
                placeholder="Answer in your own words…"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !result) check();
                }}
                className="mt-6 w-full resize-none rounded-[6px] border border-line bg-surface px-4 py-3 text-[15.5px] leading-relaxed outline-none focus:border-accent disabled:bg-[#fbfaf7]"
              />

              {!result && (
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[12px] text-muted">⌘/Ctrl + Enter to check</span>
                  <Button variant="primary" onClick={check} disabled={busy}>
                    {busy ? <Spinner /> : null}
                    {busy ? "Grading…" : answer.trim() ? "Check answer" : "I don't remember"}
                  </Button>
                </div>
              )}

              {result && (
                <div className="mt-8">
                  {/* The score is NorthPole's, and final. */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-line bg-surface px-5 py-4">
                    <div>
                      <Label>Score</Label>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className={`font-serif text-[30px] font-semibold leading-none tabular-nums ${scoreTone(result.score)}`}>{result.score}</span>
                        <span className="text-[14px] text-muted">/ 5 · {SCORE_LABEL[result.score]}</span>
                      </div>
                    </div>
                    <div className="flex gap-1.5" role="img" aria-label={`Score ${result.score} out of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={`h-2 w-7 rounded-full ${n <= result.score ? meterTone(result.score) : "bg-line"}`} />
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 grid gap-5 sm:grid-cols-2">
                    {result.right && (
                      <div className="border-l-2 border-success pl-3">
                        <Label>What you got right</Label>
                        <p className="mt-1 text-[14.5px] leading-relaxed">{result.right}</p>
                      </div>
                    )}
                    {result.missing && (
                      <div className="border-l-2 border-amber pl-3">
                        <Label>What was missing</Label>
                        <p className="mt-1 text-[14.5px] leading-relaxed">{result.missing}</p>
                      </div>
                    )}
                  </div>
                  <details className="mt-5 text-[14px]">
                    <summary className="cursor-pointer text-muted hover:text-ink">What a good answer contains</summary>
                    <p className="mt-2 leading-relaxed">{result.answerGuide}</p>
                  </details>

                  {result.practiceAdded > 0 && (
                    <div className="np-nudge mt-6 flex items-start gap-3 rounded-[8px] bg-[#f4efe4] px-4 py-3 text-[13.5px]">
                      <span className="mt-px font-semibold text-warning" aria-hidden>
                        +
                      </span>
                      <div>
                        <div className="font-medium text-ink">
                          {result.practiceAdded} practice {result.practiceAdded === 1 ? "card" : "cards"} added for {card.scopeTitle}
                        </div>
                        <div className="text-muted">
                          Aimed at {result.practiceFocus.length ? result.practiceFocus.join(" and ") : "what you missed"} · due {relativeDay(result.nextDue)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
                    <Link href={`/course/${card.courseId}/${card.topicId}?scope=${card.scopeId}`} className="text-[13px] text-muted hover:text-ink">
                      Revisit this concept
                    </Link>
                    <div className="flex items-center gap-3">
                      <span className="hidden text-[12px] text-muted sm:inline">Next review {relativeDay(result.nextDue)}</span>
                      <Button variant="primary" onClick={next}>
                        {cards && i + 1 < cards.length ? "Next card →" : "Finish"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

/** Back to wherever the learner came from (remembered by AppShell); Dashboard if they opened Review directly. */
function BackLink() {
  const place = useLastPlace();
  return (
    <Link
      href={place?.href ?? "/"}
      className="-ml-2 inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[13.5px] text-muted hover:bg-[#efede7] hover:text-ink"
    >
      <span aria-hidden>←</span> Back to {place?.label ?? "Dashboard"}
    </Link>
  );
}
