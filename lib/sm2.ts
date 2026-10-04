import type { RecallCard } from "./types";

// SM-2 (spec §9.9): deterministic scheduling, no model call.
// `quality` is the 0–5 grade, which the grader produces directly (spec §5.6).

const DAY = 24 * 60 * 60 * 1000;

export function schedule(card: RecallCard, quality: number, at = new Date()): Pick<RecallCard, "ef" | "interval" | "reps" | "due"> {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let { ef, interval, reps } = card;
  if (q < 3) {
    reps = 0;
    interval = 1;
  } else {
    reps += 1;
    interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ef);
  }
  ef = Math.max(1.3, ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  return { ef, interval, reps, due: new Date(at.getTime() + interval * DAY).toISOString() };
}

export function initialCard(dueInDays: number): Pick<RecallCard, "ef" | "interval" | "reps" | "due"> {
  return { ef: 2.5, interval: 0, reps: 0, due: new Date(Date.now() + dueInDays * DAY).toISOString() };
}

export function isDue(card: RecallCard, at = new Date()) {
  return new Date(card.due).getTime() <= at.getTime();
}
