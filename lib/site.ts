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

// Shared link-preview settings. A page's own `openGraph` replaces the layout's
// entirely (Next merges metadata one level deep), so pages spread this in to
// keep the image. JPEG, because LinkedIn and WhatsApp don't all preview WebP.
export const SHARE_IMAGE = {
  url: "/northpole-og.jpg",
  width: 1672,
  height: 941,
  type: "image/jpeg",
  alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
};

export const BASE_OPEN_GRAPH = {
  siteName: SITE_NAME,
  locale: "en_US",
  type: "website" as const,
  images: [SHARE_IMAGE],
};
