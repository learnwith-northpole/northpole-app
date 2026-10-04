"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { Aptitude, Course } from "@/lib/types";
import { Button, ErrorNote, Label, Spinner } from "./ui";

const LEVELS: { value: Aptitude; label: string; hint: string }[] = [
  { value: "beginner", label: "Complete beginner", hint: "Start from zero." },
  { value: "intermediate", label: "Intermediate", hint: "I know the basics." },
  { value: "advanced", label: "Advanced", hint: "I want depth and nuance." },
];

/** Onboarding (spec §4.2): subject → aptitude (with free text) → generated draft roadmap. */
export function OnboardingModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [subject, setSubject] = useState("");
  const [goal, setGoal] = useState("");
  const [aptitude, setAptitude] = useState<Aptitude>("beginner");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const { course } = await api<{ course: Course }>("/api/courses", { body: { subject, goal, aptitude, note } });
      router.push(`/course/${course.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 px-4 py-[12vh]" onMouseDown={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal
        aria-labelledby="onb-title"
        className="w-full max-w-lg rounded-[8px] border border-line bg-surface p-7"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {busy ? (
          <div className="py-8 text-center">
            <Spinner className="text-accent" />
            <div className="mt-4 font-serif text-[22px] font-semibold">Drafting your roadmap…</div>
            <p className="mt-1 text-[14px] text-muted">You&apos;ll be able to edit it before you start.</p>
          </div>
        ) : step === 1 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (subject.trim() || goal.trim()) setStep(2);
            }}
          >
            <Label>New course</Label>
            <h2 id="onb-title" className="mt-2 font-serif text-[26px] font-semibold leading-tight">
              What do you want to learn today?
            </h2>
            <input
              ref={input}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Memecoin trading"
              className="mt-5 h-11 w-full rounded-[6px] border border-line bg-bg px-3 text-[15px] outline-none focus:border-accent"
            />

            <div className="mt-5 flex items-center gap-3" aria-hidden>
              <span className="h-px flex-1 bg-line" />
              <span className="text-[11px] uppercase tracking-[0.08em] text-muted">or</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <label htmlFor="onb-goal" className="mt-4 block text-[14px] font-medium">
              Explain what you want to learn
            </label>
            <p className="mt-0.5 text-[12.5px] text-muted">
              Your goal, why you&apos;re learning it, what to focus on or skip. NorthPole shapes the whole course around it.
            </p>
            <textarea
              id="onb-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={5}
              maxLength={2000}
              placeholder="e.g. I want to start an Airbnb arbitrage business in Bangalore. I need to understand lease agreements, pricing and the numbers that decide whether a unit is profitable. Skip general real-estate investing."
              className="mt-2 w-full resize-y rounded-[6px] border border-line bg-bg px-3 py-2 text-[14.5px] leading-relaxed outline-none focus:border-accent"
            />
            {goal.length > 1500 && <div className="mt-1 text-right text-[11.5px] tabular-nums text-muted">{goal.length} / 2000</div>}
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={!subject.trim() && !goal.trim()}>
                Continue
              </Button>
            </div>
          </form>
        ) : (
          <div>
            <Label>{subject.trim() || "Your learning goal"}</Label>
            <h2 id="onb-title" className="mt-2 font-serif text-[26px] font-semibold leading-tight">
              How versed are you with this topic?
            </h2>
            <div className="mt-5 flex flex-col gap-2" role="radiogroup">
              {LEVELS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  role="radio"
                  aria-checked={aptitude === l.value}
                  onClick={() => setAptitude(l.value)}
                  className={`flex items-center justify-between rounded-[6px] border px-4 py-3 text-left cursor-pointer ${
                    aptitude === l.value ? "border-accent bg-accent-light/40" : "border-line hover:border-[#cfccc3]"
                  }`}
                >
                  <span className="text-[15px] font-medium">{l.label}</span>
                  <span className="text-[13px] text-muted">{l.hint}</span>
                </button>
              ))}
            </div>
            {aptitude !== "beginner" && (
              <div className="mt-4">
                <label className="text-[13px] text-muted" htmlFor="onb-note">
                  Describe what you already know - NorthPole skips it and goes deeper where you&apos;re ready.
                </label>
                <textarea
                  id="onb-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="e.g. I understand market cap and liquidity, but not how new pairs get launched."
                  className="mt-2 w-full resize-none rounded-[6px] border border-line bg-bg px-3 py-2 text-[14.5px] outline-none focus:border-accent"
                />
              </div>
            )}
            {error && (
              <div className="mt-4">
                <ErrorNote message={error} />
              </div>
            )}
            <div className="mt-6 flex justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button variant="primary" onClick={generate}>
                Draft my roadmap
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
