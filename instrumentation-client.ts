import posthog from "posthog-js";

// Product analytics (PostHog). Runs before the app becomes interactive.
// Off unless NEXT_PUBLIC_POSTHOG_KEY is set.
//
// Privacy choices:
//  - session recording is off: lessons, threads and uploads are personal;
//  - person profiles only for signed-in users (identified by their account ID,
//    never their email);
//  - elements marked "ph-no-capture" (learners' own text) are skipped by click
//    autocapture.
const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (key) {
  try {
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.includes("eu") ? "https://eu.posthog.com" : "https://us.posthog.com",
      defaults: "2026-08-30",
      capture_pageview: "history_change", // App Router navigations count as page views
      capture_pageleave: true, // time on page and session length
      person_profiles: "identified_only",
      disable_session_recording: true,
    });
  } catch (e) {
    console.error("[northpole] analytics failed to start", e);
  }
}
