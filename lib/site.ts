// The public base URL, for metadata, robots.txt and the sitemap.
// Set NEXT_PUBLIC_SITE_URL in production (e.g. https://northpole.app).
const raw =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const SITE_URL = (raw.startsWith("http") ? raw : `https://${raw}`).replace(/\/$/, "");

export const SITE_NAME = "NorthPole";
export const SITE_TAGLINE = "AI conversations disappear. Knowledge shouldn't.";
export const SITE_DESCRIPTION =
  "NorthPole turns anything you want to learn into a structured course: an AI-built roadmap, concept-by-concept explanations with real sources, threaded questions, diagrams and spaced-repetition review.";
