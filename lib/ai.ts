import "server-only";
import * as G from "./gemini";
import * as P from "./prompts";
import type { Aptitude, CompactState, Course, Scope, Source, Thread, Topic } from "./types";

// One function per call type in the model-tiering table (spec §9.3).
// In demo mode (no GEMINI_API_KEY) each returns canned output so the whole
// flow can be exercised without a key.

export interface RoadmapDraft {
  title: string;
  tagline: string;
  topics: { title: string; summary: string }[];
}

export async function generateRoadmap(subject: string, aptitude: Aptitude, note: string, goal = ""): Promise<RoadmapDraft> {
  if (G.demoMode()) return demo.roadmap(subject || goal.split(/\s+/).slice(0, 3).join(" "));
  const r = await G.generateJSON<RoadmapDraft>("best", P.ROADMAP_SYSTEM, P.roadmapPrompt(subject, aptitude, note, goal), P.ROADMAP_SCHEMA);
  return { ...r, topics: r.topics.filter((t) => t.title?.trim()).slice(0, 14) };
}

/** Best tier: the next-level roadmap from a finished course's learning record. */
export async function generateLevelUpRoadmap(course: Course, next: Aptitude, record: string): Promise<RoadmapDraft> {
  if (G.demoMode()) return demo.roadmap(course.subject);
  const r = await G.generateJSON<RoadmapDraft>("best", P.ROADMAP_SYSTEM, P.levelUpPrompt(course, next, record), P.ROADMAP_SCHEMA);
  return { ...r, topics: r.topics.filter((t) => t.title?.trim()).slice(0, 14) };
}

/** Concept scopes, validated against lesson beats and regenerated once (spec §5.3). */
export async function generateScopes(course: Course, topic: Topic): Promise<{ title: string; brief: string }[]> {
  if (G.demoMode()) return demo.scopes(topic);
  type R = { scopes: { title: string; brief: string }[] };
  let { scopes } = await G.generateJSON<R>("fast", P.SCOPES_SYSTEM, P.scopesPrompt(course, topic), P.SCOPES_SCHEMA);
  const rejected = scopes.filter((s) => P.isBeat(s.title)).map((s) => s.title);
  if (rejected.length) {
    ({ scopes } = await G.generateJSON<R>("fast", P.SCOPES_SYSTEM, P.scopesPrompt(course, topic, rejected), P.SCOPES_SCHEMA));
  }
  const clean = scopes.filter((s) => s.title?.trim() && !P.isBeat(s.title)).slice(0, 10);
  if (clean.length < 3) throw new Error("Could not generate concept-level scopes for this topic. Try regenerating.");
  return clean;
}

/** Fast tier: exact Wikipedia article titles for a concept; verified against Wikipedia by the caller. */
export async function suggestWikiTitles(course: Course, topic: Topic, scope: Scope): Promise<string[]> {
  if (G.demoMode()) return [];
  try {
    const r = await G.generateJSON<{ titles?: string[] }>("fast", P.WIKI_SYSTEM, P.wikiPrompt(course, topic, scope), P.WIKI_SCHEMA);
    return (r.titles ?? []).filter((t) => typeof t === "string" && t.trim()).slice(0, 4);
  } catch {
    return []; // falls back to full-text search
  }
}

/** A specific YouTube search for one lesson section, written from what it teaches. */
export async function videoQuery(course: Course, topic: Topic, scope: Scope, text: string, followUp: boolean): Promise<string> {
  const fallback = `${scope.title} ${course.subject} explained`;
  if (G.demoMode()) return fallback;
  try {
    const r = await G.generateJSON<{ query?: string }>("fast", P.VIDEO_QUERY_SYSTEM, P.videoQueryPrompt(course, topic, scope, text, followUp), P.VIDEO_QUERY_SCHEMA);
    const q = (r.query ?? "").replace(/["“”]/g, "").trim();
    return q && q.length <= 100 ? q : fallback;
  } catch {
    return fallback;
  }
}

/** Which candidates (by index) fit the section, best first; null when the model couldn't be asked. */
export async function pickVideos(course: Course, scope: Scope, text: string, candidates: string[]): Promise<number[] | null> {
  if (G.demoMode()) return null;
  try {
    const r = await G.generateJSON<{ picks?: number[] }>("fast", P.VIDEO_PICK_SYSTEM, P.videoPickPrompt(course, scope, text, candidates), P.VIDEO_PICK_SCHEMA);
    return (r.picks ?? []).filter((n) => Number.isInteger(n) && n >= 0 && n < candidates.length);
  } catch {
    return null;
  }
}

/** Up to 2 places a note connects to, by candidate index, with why. */
export async function suggestNoteLinks(where: string, note: string, candidates: string[]): Promise<{ index: number; reason: string }[]> {
  if (G.demoMode() || !candidates.length) return [];
  const r = await G.generateJSON<{ picks?: { index: number; reason: string }[] }>("fast", P.NOTE_LINK_SYSTEM, P.noteLinkPrompt(where, note, candidates), P.NOTE_LINK_SCHEMA);
  return (r.picks ?? [])
    .filter((p) => Number.isInteger(p.index) && p.index >= 0 && p.index < candidates.length)
    .map((p) => ({ index: p.index, reason: String(p.reason ?? "").slice(0, 120) }))
    .slice(0, 2);
}

/** Pairs of topics (by index) that inform each other, with why. */
export async function suggestMapLinks(topics: string[]): Promise<{ a: number; b: number; reason: string }[]> {
  if (G.demoMode() || topics.length < 2) return [];
  const r = await G.generateJSON<{ pairs?: { a: number; b: number; reason: string }[] }>("fast", P.MAP_LINK_SYSTEM, topics.join("\n"), P.MAP_LINK_SCHEMA);
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n < topics.length;
  return (r.pairs ?? []).filter((p) => ok(p.a) && ok(p.b) && p.a !== p.b).map((p) => ({ ...p, reason: String(p.reason ?? "").slice(0, 120) })).slice(0, 5);
}

export interface ImagePlan {
  kind: "depiction" | "illustration";
  prompt: string;
  caption: string;
  commonsQuery: string;
  refuse: boolean;
  reason: string;
}

/**
 * Turns a @polaroid request plus learning context into an image prompt.
 * Best tier: a vague prompt is the main cause of inaccurate images, and this
 * call is tiny next to the image itself.
 */
export async function planImage(course: Course, topic: Topic, scope: Scope, recent: string[], request: string): Promise<ImagePlan> {
  if (G.demoMode()) {
    return {
      kind: "illustration",
      prompt: `Editorial illustration explaining ${scope.title} as a simple visual metaphor, warm off-white background, forest green and amber accents, no text, no labels`,
      caption: `A visual metaphor for ${scope.title.toLowerCase()}.`,
      commonsQuery: "",
      refuse: false,
      reason: "",
    };
  }
  type R = Partial<Omit<ImagePlan, "commonsQuery">> & { commons_query?: string };
  const r = await G.generateJSON<R>("best", P.POLAROID_SYSTEM, P.polaroidPrompt(course, topic, scope, recent, request), P.POLAROID_SCHEMA);
  return {
    kind: r.kind === "depiction" ? "depiction" : "illustration",
    prompt: (r.prompt ?? "").trim(),
    caption: (r.caption ?? "").trim(),
    commonsQuery: (r.commons_query ?? "").trim(),
    refuse: !!r.refuse,
    reason: (r.reason ?? "").trim(),
  };
}

export function streamExplanation(course: Course, topic: Topic, scope: Scope, mode: "start" | "more", sources: Source[] = []) {
  if (G.demoMode()) return demo.stream(demo.explanation(topic, scope, mode));
  return G.streamText("best", P.explainSystem(course, topic, topic.scopes ?? [], sources), [
    { role: "user", text: P.explainPrompt(scope, mode) },
  ]);
}

export function streamThreadAnswer(
  course: Course,
  topic: Topic,
  scope: Scope,
  thread: Thread,
  related?: { title: string; points: string[] },
  /** Downloaded attachments by storage path; paths not in the map are sent as text only. */
  images?: Map<string, { mime: string; data: string }>,
  /** What the learner's # references point at (lib/refs.ts). */
  references?: string,
) {
  if (G.demoMode()) {
    const q = thread.messages[thread.messages.length - 1]?.text ?? "";
    return demo.stream(demo.answer(scope, q, related?.title));
  }
  return G.streamText(
    "best",
    P.threadSystem(course, topic, scope, related, references),
    thread.messages.map((m) => ({
      role: m.role,
      text: P.withRefs(m.quote ? P.withQuote(m.text, m.quote) : m.text, m.refs),
      images: m.role === "user" ? m.images?.flatMap((path) => images?.get(path) ?? []) : undefined,
    })),
  );
}

export async function summarizeScope(
  course: Course,
  topic: Topic,
  scope: Scope,
  how: "done" | "known",
): Promise<{ state: CompactState; question: string; answerGuide: string }> {
  type R = CompactState & { recall_question: string; answer_guide: string };
  const r: R = G.demoMode()
    ? demo.state(scope)
    : await G.generateJSON<R>("fast", P.STATE_SYSTEM, P.statePrompt(course, topic, scope, how), P.STATE_SCHEMA);
  return {
    state: {
      key_points_covered: r.key_points_covered ?? [],
      user_questions_asked: r.user_questions_asked ?? [],
      demonstrated_understanding: r.demonstrated_understanding ?? "unknown",
    },
    question: r.recall_question,
    answerGuide: r.answer_guide,
  };
}

export async function gradeAnswer(question: string, guide: string, answer: string) {
  type R = { score: number; right: string | string[]; missing: string | string[] };
  if (G.demoMode()) return demo.grade(answer);
  const r = await G.generateJSON<R>("best", P.GRADE_SYSTEM, P.gradePrompt(question, guide, answer), P.GRADE_SCHEMA);
  const right = Array.isArray(r.right) ? r.right.join("; ") : (r.right ?? "");
  const missing = Array.isArray(r.missing) ? r.missing.join("; ") : (r.missing ?? "");
  // 1-5; a blank answer is always a 1.
  const score = answer.trim() ? Math.max(1, Math.min(5, Math.round(Number(r.score) || 1))) : 1;
  return { score, right, missing };
}

/** Fast tier: practice questions aimed at what a weak answer missed. */
export async function generatePracticeCards(
  context: Parameters<typeof P.practicePrompt>[0],
  card: { question: string; answerGuide: string },
  answer: string,
  missing: string,
  count: number,
): Promise<{ question: string; answerGuide: string; focus: string }[]> {
  if (count <= 0) return [];
  if (G.demoMode()) {
    return Array.from({ length: count }, (_, i) => ({
      question: i === 0 ? `Explain ${context.concept.toLowerCase()} in your own words, as if to a friend.` : `Give a short example where ${context.concept.toLowerCase()} matters.`,
      answerGuide: context.brief,
      focus: context.concept.toLowerCase(),
    }));
  }
  type R = { cards?: { question?: string; answer_guide?: string; focus?: string }[] };
  const r = await G.generateJSON<R>("fast", P.PRACTICE_SYSTEM, P.practicePrompt(context, card, answer, missing, count), P.PRACTICE_SCHEMA);
  return (r.cards ?? [])
    .filter((c) => c.question?.trim())
    .slice(0, count)
    .map((c) => ({ question: c.question!.trim(), answerGuide: (c.answer_guide ?? "").trim(), focus: (c.focus ?? "").trim() }));
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (G.demoMode()) return texts.map(demo.embed);
  return G.embed(texts);
}

export function topicEmbeddingText(topic: Topic) {
  return [topic.title, topic.summary, ...(topic.scopes ?? []).map((s) => `${s.title}: ${s.brief}`)].join("\n");
}

// ---------------------------------------------------------------- demo mode

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const demo = {
  async *stream(text: string): AsyncGenerator<string> {
    for (const word of text.split(/(?<= )/)) {
      await sleep(12);
      yield word;
    }
  },

  roadmap(subject: string): RoadmapDraft {
    const s = subject.trim() || "Your subject";
    const cap = s.charAt(0).toUpperCase() + s.slice(1);
    return {
      title: cap,
      tagline: `Understand ${s.toLowerCase()} from first principles.`,
      topics: [
        ["Core Vocabulary", `The handful of terms everything else in ${s.toLowerCase()} is built on.`],
        ["Market Cap", "How total value is measured, and why the headline number can mislead."],
        ["Liquidity", "Why the depth of a market decides how easily a price can move."],
        ["Trading Pairs", "How two assets form a market and where its price comes from."],
        ["Volume", "What trading activity tells you, and when it is noise."],
        ["Token Supply", "Circulating versus total supply, and why unlocks matter."],
        ["Risk Management", "Sizing positions so a single mistake can't end the journey."],
      ].map(([title, summary]) => ({ title, summary })),
    };
  },

  scopes(topic: Topic) {
    const t = topic.title;
    return [
      [`What ${t} measures`, `The core definition of ${t.toLowerCase()} and what it captures.`],
      [`How ${t} is calculated`, `The inputs behind ${t.toLowerCase()} and how they combine.`],
      [`${t} versus price`, `Why ${t.toLowerCase()} and price move differently.`],
      [`Reading ${t} on a chart`, `Where ${t.toLowerCase()} shows up in everyday tools.`],
      [`${t} as a risk signal`, `How ${t.toLowerCase()} changes the risk of a position.`],
      [`Common ${t} traps`, `Situations where ${t.toLowerCase()} gives a misleading picture.`],
    ].map(([title, brief]) => ({ title, brief }));
  },

  explanation(topic: Topic, scope: Scope, mode: "start" | "more") {
    if (mode === "more")
      return `Going one level deeper on **${scope.title}**: consider the edge case where the usual rule breaks down. When a market is thin, small trades move the number disproportionately, so the same reading means something different at different sizes.\n\n*Demo mode* — add a Gemini key to get real explanations.`;
    return `**${scope.title}** is one of the building blocks of ${topic.title.toLowerCase()}. ${scope.brief}\n\nThink of it like a gauge on a dashboard: on its own it tells you one thing, but read next to the other gauges it starts to tell a story.\n\n**Example.** Two tokens can show the same headline number while behaving completely differently, because the inputs behind that number are different.\n\n**The distinction that matters:** what the number *measures* is not the same as what it *implies*. Keep those apart and most beginner mistakes disappear.\n\n> Try this: find one real example and say, in one sentence, what this concept tells you about it.\n\n*Demo mode* — this is placeholder text. Add \`GEMINI_API_KEY\` to \`.env.local\` for real teaching.`;
  },

  answer(scope: Scope, question: string, relatedTitle?: string) {
    return `Good thread to open. In the context of **${scope.title}**, the short answer to "${question.slice(0, 80)}" is that it depends on the inputs behind the number rather than the number itself.${
      relatedTitle ? `\n\nThis also connects to **${relatedTitle}** — the two concepts are usually read together.` : ""
    }\n\n*Demo mode answer.*`;
  },

  state(scope: Scope) {
    const qs = scope.threads.flatMap((t) => t.messages.filter((m) => m.role === "user").map((m) => m.text));
    return {
      key_points_covered: [`${scope.title.toLowerCase()} = ${scope.brief.replace(/\.$/, "").toLowerCase()}`],
      user_questions_asked: qs.slice(0, 5),
      demonstrated_understanding: (qs.length ? "moderate" : "unknown") as CompactState["demonstrated_understanding"],
      recall_question: `In your own words, what is ${scope.title.toLowerCase()} and why does it matter?`,
      answer_guide: scope.brief,
    };
  },

  grade(answer: string) {
    const words = answer.trim().split(/\s+/).filter(Boolean).length;
    const score = words === 0 ? 1 : words < 6 ? 2 : words < 20 ? 3 : 4;
    return {
      score,
      right: words ? "You recalled the general idea of the concept." : "",
      missing: score < 4 ? "Demo grading only counts length - add a Gemini key for real grading." : "",
    };
  },

  /** Hashed bag-of-words vector, enough to exercise routing in demo mode. */
  embed(text: string): number[] {
    const v = new Array(256).fill(0);
    for (const w of text.toLowerCase().match(/[a-z]{3,}/g) ?? []) {
      const stem = w.replace(/(ing|ity|es|s)$/, "");
      let h = 0;
      for (const ch of stem) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      v[h % 256] += 1;
    }
    return v;
  },
};
