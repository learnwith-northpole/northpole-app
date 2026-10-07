import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Only public pages: everything else requires an account. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/login`, changeFrequency: "monthly", priority: 0.5 },
  ];
}
