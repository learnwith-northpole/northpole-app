import type { NextConfig } from "next";

// Analytics (PostHog) is relayed through this site's own /ingest path, so ad
// blockers that block analytics domains don't silently drop events.
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST?.includes("eu") ? "eu" : "us";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `https://${posthogHost}-assets.i.posthog.com/static/:path*` },
      { source: "/ingest/:path*", destination: `https://${posthogHost}.i.posthog.com/:path*` },
    ];
  },
  // PostHog's API paths use trailing slashes; don't let Next redirect them.
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
