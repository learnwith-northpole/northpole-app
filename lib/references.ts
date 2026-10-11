import "server-only";
import { pickVideos, videoQuery } from "./ai";
import type { Course, Figure, Scope, SectionVideos, Source, Topic, Video } from "./types";

// Real references for a scope, fetched once and saved with it:
//  - Wikipedia (free, no key): summaries are given to the model as numbered
//    sources it may cite as [n], so citations point at real pages.
//  - YouTube Data API (free ~99 lookups/day, needs YOUTUBE_API_KEY): videos for
//    each lesson section, played inside NorthPole. Without a key the UI links
//    to a YouTube search instead.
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

type Img = { source?: string; width?: number; height?: number };

/**
 * A display-sized version of the article's lead image. Wikimedia thumbnail URLs
 * encode their width ("/320px-…"); 960px is one of its standard sizes.
 */
function leadImage(thumb?: Img, original?: Img): Source["image"] {
  if (!thumb?.source || !original?.width || !original?.height) return undefined;
  const width = Math.min(960, original.width);
  const url = original.width > 960 ? thumb.source.replace(/\/\d+px-/, "/960px-") : (original.source ?? thumb.source);
  return { url, width, height: Math.round((original.height / original.width) * width) };
}

async function wikiSummary(title: string) {
  const data = await getJSON<{
    type?: string;
    title?: string;
    extract?: string;
    content_urls?: { desktop?: { page?: string } };
    thumbnail?: Img;
    originalimage?: Img;
  }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
  if (!data || data.type === "disambiguation" || !data.extract || !data.content_urls?.desktop?.page) return null;
  return {
    title: data.title ?? title,
    url: data.content_urls.desktop.page,
    snippet: data.extract.slice(0, 900),
    image: leadImage(data.thumbnail, data.originalimage),
  };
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

const YT = "https://www.googleapis.com/youtube/v3";
/** Long enough to explain something, short enough to watch mid-lesson (Shorts and full courses are out). */
const MIN_SECONDS = 90;
const MAX_SECONDS = 25 * 60;

/** "PT1H2M3S" → seconds. */
function seconds(iso?: string) {
  const m = iso?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

const clock = (t: number) => {
  const h = Math.floor(t / 3600);
  const mm = String(Math.floor((t % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(t % 60).padStart(2, "0")}`;
};

const views = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

/**
 * Up to 3 embeddable videos for one section of a lesson, chosen for what that
 * section teaches: the model writes a specific search from the text, results
 * that are too short, too long or not embeddable are dropped, and the model
 * picks the ones that really match (possibly none). Null when YouTube isn't
 * configured or the lookup failed (so it's retried later, not saved).
 * Costs 101 units of the 10,000/day YouTube quota.
 */
export async function findSectionVideos(course: Course, topic: Topic, scope: Scope, text: string, followUp: boolean): Promise<SectionVideos | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key || !text.trim()) return null;
  const query = await videoQuery(course, topic, scope, text, followUp);

  type Search = { items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; description?: string } }[] };
  const search = await getJSON<Search>(
    `${YT}/search?part=snippet&type=video&maxResults=10&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=en&q=${encodeURIComponent(query)}&key=${key}`,
  );
  if (!search) return null;
  const hits = (search.items ?? []).filter((i) => i.id?.videoId);
  if (!hits.length) return { query, videos: [] };

  type Details = { items?: { id: string; contentDetails?: { duration?: string }; statistics?: { viewCount?: string }; status?: { embeddable?: boolean } }[] };
  const details = await getJSON<Details>(`${YT}/videos?part=contentDetails,statistics,status&id=${hits.map((h) => h.id!.videoId).join(",")}&key=${key}`);
  const info = new Map((details?.items ?? []).map((d) => [d.id, d]));

  const candidates = hits.flatMap((h) => {
    const id = h.id!.videoId!;
    const d = info.get(id);
    const length = seconds(d?.contentDetails?.duration);
    if (details && (!d || d.status?.embeddable === false || length < MIN_SECONDS || length > MAX_SECONDS)) return [];
    const video: Video = {
      id,
      title: decode(h.snippet?.title ?? ""),
      channel: decode(h.snippet?.channelTitle ?? ""),
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      ...(length ? { duration: clock(length) } : {}),
    };
    return [{ video, views: Number(d?.statistics?.viewCount ?? 0), description: decode(h.snippet?.description ?? "").slice(0, 140) }];
  });
  if (!candidates.length) return { query, videos: [] };

  const lines = candidates.map(
    (c, i) => `[${i}] ${c.video.title} - ${c.video.channel}${c.video.duration ? ` · ${c.video.duration}` : ""} · ${views(c.views)} views · ${c.description}`,
  );
  const picks = await pickVideos(course, scope, text, lines);
  // Without the model's pick, fall back to YouTube's own relevance order.
  const chosen = picks === null ? candidates.slice(0, 3) : [...new Set(picks)].slice(0, 3).map((i) => candidates[i]);
  return { query, videos: chosen.map((c) => c.video) };
}

const stripHtml = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/**
 * The best-matching real image on Wikimedia Commons (diagrams, photos), sized
 * for display, with its license and author. Free, no key, accurate - used next
 * to AI illustrations of real-world things, which image models get wrong.
 */
export async function findCommonsFigure(query: string): Promise<Figure | null> {
  if (!query.trim()) return null;
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=6" +
    `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap|drawing`)}` +
    "&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=960";
  type Info = { thumburl?: string; thumbwidth?: number; thumbheight?: number; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value?: string }> };
  const data = await getJSON<{ query?: { pages?: Record<string, { title: string; index?: number; imageinfo?: Info[] }> } }>(url);
  const pages = Object.values(data?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl || !ii.descriptionurl || (ii.thumbwidth ?? 0) < 300) continue;
    // Skip panoramas and strips (e.g. 4:1 simulation crops): learners need a readable figure.
    const ratio = (ii.thumbwidth ?? 1) / (ii.thumbheight ?? 1);
    if (ratio > 2.4 || ratio < 0.4) continue;
    if (!/^image\/(jpeg|png|svg\+xml|gif|webp)$/.test(ii.mime ?? "")) continue;
    const meta = ii.extmetadata ?? {};
    return {
      url: ii.thumburl,
      width: ii.thumbwidth ?? 960,
      height: ii.thumbheight ?? 640,
      title: p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "),
      pageUrl: ii.descriptionurl,
      license: stripHtml(meta.LicenseShortName?.value ?? "See source"),
      author: stripHtml(meta.Artist?.value ?? "").slice(0, 80) || "Wikimedia Commons contributor",
    };
  }
  return null;
}
