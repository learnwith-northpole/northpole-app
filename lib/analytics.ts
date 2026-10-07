"use client";

import posthog from "posthog-js";

// Thin wrapper so the app never depends on analytics being configured or
// loaded (ad blockers, missing key): every call is a safe no-op then.

const enabled = () => !!process.env.NEXT_PUBLIC_POSTHOG_KEY && posthog.__loaded;

/** A named product event, e.g. track("course_created", { aptitude }). Never pass learners' text. */
export function track(event: string, props?: Record<string, string | number | boolean | null | undefined>) {
  try {
    if (enabled()) posthog.capture(event, props);
  } catch {}
}

/** Links events to the signed-in account (ID only), so users and retention are counted per person. */
export function identify(userId: string, props?: Record<string, string | number | boolean>) {
  try {
    if (enabled() && posthog.get_distinct_id() !== userId) posthog.identify(userId, props);
  } catch {}
}

/** On sign out: the next person on this browser starts as a new anonymous visitor. */
export function resetAnalytics() {
  try {
    if (enabled()) posthog.reset();
  } catch {}
}
