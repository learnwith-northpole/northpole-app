"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, ErrorNote, Label, Spinner } from "@/components/ui";
import { api, relativeDay } from "@/lib/client";
import { useLastPlace } from "@/lib/lastPlace";

interface DueCard {
  id: string;
  question: string;
  reps: number;
  courseId: string;
  topicId: string;
  scopeId: string;
  courseTitle: string;
  topicTitle: string;
  scopeTitle: string;
}

interface Grade {
  score: number;
  right: string;
  missing: string;
  answerGuide: string;
}

const SCORE_LABEL = ["No recall", "Mostly wrong", "Partial", "Core idea, gaps", "Minor gaps", "Complete"];

/**
 * Spaced recall (spec §5.6): answer in your own words, see the grader's
 * reasoning, accept or override the 0–5 score, and SM-2 schedules the card.
 */
export default function ReviewPage() {
  const [cards, setCards] = useState<DueCard[] | null>(null);
  const [nextDue, setNextDue] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [grade, setGrade] = useState<Grade | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);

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
    if (!card) return;
    setBusy(true);
    setError(null);
    try {
      const g = await api<Grade>(`/api/review/${card.id}`, { body: { answer } });
      setGrade(g);
      setScore(g.score);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!card || !grade || score === null) return;
    setBusy(true);
    try {
      await api(`/api/review/${card.id}`, {
        method: "PUT",
        body: { answer, score, modelScore: grade.score, right: grade.right, missing: grade.missing },
      });
      setDone((d) => d + 1);
      setAnswer("");
      setGrade(null);
      setScore(null);
      if (cards && i + 1 >= cards.length) load();
      else setI(i + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const remaining = cards ? cards.length - i : 0;

  return (
    <AppShell dueCount={cards ? remaining : undefined}>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-5 py-10 md:px-10 md:py-14">
          <BackLink />
          <div className="mt-6 flex items-baseline justify-between">
            <Label>Review</Label>
            {cards && cards.length > 0 && (
              <span className="text-[12.5px] tabular-nums text-muted">
                {remaining} left{done ? ` · ${done} done` : ""}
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
              <h1 className="font-serif text-[30px] font-semibold">{done ? "Review complete." : "Nothing due."}</h1>
              <p className="mt-2 text-[15px] text-muted">
                {nextDue ? `Your next review is ${relativeDay(nextDue)}.` : "Finishing a scope creates a recall card for it."}
              </p>
              <Link href="/" className="mt-6 inline-block">
                <Button>Back to dashboard</Button>
              </Link>
            </div>
          )}

          {card && (
            <div className="mt-6">
              <div className="text-[12.5px] text-muted">
                {card.courseTitle} · {card.topicTitle} · <span className="text-ink">{card.scopeTitle}</span>
              </div>
              <h1 className="mt-3 font-serif text-[26px] leading-snug font-semibold">{card.question}</h1>

              <textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                disabled={!!grade || busy}
                rows={5}
                autoFocus
                placeholder="Answer in your own words…"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !grade) check();
                }}
                className="mt-6 w-full resize-none rounded-[6px] border border-line bg-surface px-4 py-3 text-[15.5px] leading-relaxed outline-none focus:border-accent disabled:bg-[#fbfaf7]"
              />

              {!grade && (
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[12px] text-muted">⌘/Ctrl + Enter to check</span>
                  <Button variant="primary" onClick={check} disabled={busy}>
                    {busy ? <Spinner /> : null}
                    {answer.trim() ? "Check answer" : "I don't remember"}
                  </Button>
                </div>
              )}

              {grade && score !== null && (
                <div className="mt-8">
                  <div className="grid gap-5 sm:grid-cols-2">
                    {grade.right && (
                      <div className="border-l-2 border-success pl-3">
                        <Label>What you got right</Label>
                        <p className="mt-1 text-[14.5px] leading-relaxed">{grade.right}</p>
                      </div>
                    )}
                    {grade.missing && (
                      <div className="border-l-2 border-amber pl-3">
                        <Label>What was missing</Label>
                        <p className="mt-1 text-[14.5px] leading-relaxed">{grade.missing}</p>
                      </div>
                    )}
                  </div>
                  <details className="mt-5 text-[14px]">
                    <summary className="cursor-pointer text-muted hover:text-ink">What a good answer contains</summary>
                    <p className="mt-2 leading-relaxed">{grade.answerGuide}</p>
                  </details>

                  <div className="mt-8 border-t border-line pt-5">
                    <div className="flex items-baseline justify-between">
                      <Label>Score</Label>
                      <span className="text-[12px] text-muted">
                        Grader said {grade.score} · {score !== grade.score ? "you overrode it" : "change it if it's wrong"}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Score">
                      {SCORE_LABEL.map((label, s) => (
                        <button
                          key={s}
                          role="radio"
                          aria-checked={score === s}
                          onClick={() => setScore(s)}
                          className={`rounded-[6px] border px-1 py-2 text-center cursor-pointer ${
                            score === s ? "border-accent bg-accent text-white" : "border-line bg-surface hover:border-[#cfccc3]"
                          }`}
                        >
                          <div className="text-[15px] font-semibold tabular-nums">{s}</div>
                          <div className={`mt-0.5 hidden text-[10.5px] leading-tight sm:block ${score === s ? "text-white/80" : "text-muted"}`}>{label}</div>
                        </button>
                      ))}
                    </div>
                    <div className="mt-6 flex items-center justify-between">
                      <Link href={`/course/${card.courseId}/${card.topicId}?scope=${card.scopeId}`} className="text-[13px] text-muted hover:text-ink">
                        Revisit this scope
                      </Link>
                      <Button variant="primary" onClick={commit} disabled={busy}>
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
