import "server-only";
import type { Course, Scope, Source, Topic, Video } from "./types";

// Real references for a scope, fetched once and saved with it:
//  - Wikipedia (free, no key): summaries are given to the model as numbered
//    sources it may cite as [n], so citations point at real pages.
//  - YouTube Data API (free 100 searches/day, needs YOUTUBE_API_KEY): videos
//    that explain the same concept. Without a key the UI links to a search.
// Lookups are best-effort: a slow or failed lookup never blocks teaching.

const UA = "NorthPole/0.1 (educational learning app)";
const TIMEOUT = 4000;

async function getJSON<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function wikiSearch(query: string): Promise<string[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=4&srsearch=${encodeURIComponent(query)}`;
  const data = await getJSON<{ query?: { search?: { title: string }[] } }>(url);
  return data?.query?.search?.map((s) => s.title) ?? [];
}

async function wikiSummary(title: string) {
  const data = await getJSON<{ type?: string; title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } }>(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
  );
  if (!data || data.type === "disambiguation" || !data.extract || !data.content_urls?.desktop?.page) return null;
  return { title: data.title ?? title, url: data.content_urls.desktop.page, snippet: data.extract.slice(0, 900) };
}

/** An exact title, or failing that the top search hit for it ("Constant product market maker" → the real article). */
async function resolve(title: string) {
  const exact = await wikiSummary(title);
  if (exact) return exact;
  const [top] = await wikiSearch(title);
  return top ? wikiSummary(top) : null;
}

/**
 * Up to 3 Wikipedia summaries for the scope, numbered for citation. The model
 * suggests article titles (it knows Wikipedia well); every one is verified
 * against Wikipedia, so only pages that really exist can be cited. Full-text
 * search on the scope is the fallback when no titles are suggested.
 */
export async function findSources(course: Course, topic: Topic, scope: Scope, suggested: string[]): Promise<Source[]> {
  const titles = suggested.length ? suggested.slice(0, 4) : (await wikiSearch(`${scope.title} ${topic.title}`)).slice(0, 3);
  const pages = (await Promise.all(titles.map(resolve))).filter((p): p is NonNullable<typeof p> => !!p);
  const unique = [...new Map(pages.map((p) => [p.url, p])).values()];
  return unique.slice(0, 3).map((p, i) => ({ n: i + 1, ...p }));
}

export const youtubeConfigured = () => !!process.env.YOUTUBE_API_KEY;

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Up to 3 embeddable videos explaining the concept, or null when no API key is set. */
export async function findVideos(course: Course, scope: Scope): Promise<Video[] | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const q = `${scope.title} ${course.subject} explained`;
  const url =
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=3&videoEmbeddable=true` +
    `&safeSearch=strict&relevanceLanguage=en&q=${encodeURIComponent(q)}&key=${key}`;
  type R = { items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } } }[] };
  const data = await getJSON<R>(url);
  if (!data) return null;
  return (data.items ?? [])
    .filter((i) => i.id?.videoId)
    .map((i) => ({
      id: i.id!.videoId!,
      title: decode(i.snippet?.title ?? ""),
      channel: decode(i.snippet?.channelTitle ?? ""),
      thumbnail: i.snippet?.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${i.id!.videoId}/mqdefault.jpg`,
    }));
}
