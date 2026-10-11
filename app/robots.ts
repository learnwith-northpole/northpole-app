import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Public pages can be crawled; learners' courses, reviews and the API never are. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/login"], disallow: ["/api/", "/course/", "/review", "/auth/", "/ingest/", "/map", "/notebooks"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
