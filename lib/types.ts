// Data model for the dogfooding build (spec §3, §5.3–5.6, §9.2).
// Stored in Supabase (supabase/migrations): one jsonb document per course.

export type Aptitude = "beginner" | "intermediate" | "advanced";

/** "skipped": passed over with Next without being learned (shown amber in progress bars). */
export type ScopeStatus = "not_started" | "in_progress" | "done" | "known" | "skipped";

/** Compact state (spec §9.2): downstream calls read this, never the transcript. */
export interface CompactState {
  key_points_covered: string[];
  user_questions_asked: string[];
  demonstrated_understanding: "low" | "moderate" | "high" | "unknown";
}

export interface Message {
  role: "user" | "model";
  text: string;
  at: string;
  /** Model message whose image was generated with @polaroid (AI illustration). */
  generated?: boolean;
  /** A real, accurate figure found for a @polaroid request (Wikimedia Commons). */
  figure?: Figure;
  /** Storage paths ("<user id>/<file>") of images attached to a question. */
  images?: string[];
}

export interface RoutingSuggestion {
  topicId: string;
  topicTitle: string;
  score: number;
  status: "suggested" | "connected" | "dismissed";
}

export interface Thread {
  id: string;
  createdAt: string;
  messages: Message[];
  routing?: RoutingSuggestion;
}

/** A real reference the model was given and may cite as [n]. */
export interface Source {
  n: number;
  title: string;
  url: string;
  snippet: string;
  /** The article's lead image (hosted by Wikimedia), when it has one. */
  image?: { url: string; width: number; height: number };
}

/** A real image from Wikimedia Commons, with what its license requires us to show. */
export interface Figure {
  url: string;
  width: number;
  height: number;
  title: string;
  pageUrl: string;
  license: string;
  author: string;
}

/** A YouTube video explaining the scope's concept. */
export interface Video {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
}

/** A scope is one concept (spec §5.3). */
export interface Scope {
  id: string;
  title: string;
  brief: string;
  status: ScopeStatus;
  explanation: string;
  /** "Explain more" continuations, appended in order. */
  more: string[];
  threads: Thread[];
  state?: CompactState;
  /** Sources given to the model when it explained this scope (cited inline as [n]). */
  sources?: Source[];
  /** Videos found for this scope; undefined = not looked up yet. */
  videos?: Video[];
}

export interface Topic {
  id: string;
  title: string;
  summary: string;
  /** null until the user reaches the topic (lazy generation, spec §9.5). */
  scopes: Scope[] | null;
}

export interface Course {
  id: string;
  subject: string;
  title: string;
  tagline: string;
  aptitude: Aptitude;
  aptitudeNote: string;
  /** The learner's own description of what they want to learn and why (optional). */
  goal?: string;
  /** The course this one levels up from (e.g. Beginner → Intermediate). */
  basedOn?: { courseId: string; title: string; aptitude: Aptitude };
  /** The next-level course created from this one, if any. */
  nextCourseId?: string;
  status: "draft" | "active";
  topics: Topic[];
  createdAt: string;
  lastVisited: { topicId: string; scopeId?: string; at: string } | null;
}

/** A cross-topic thread, linked to both topics (spec §5.4). */
export interface Connection {
  id: string;
  courseId: string;
  fromTopicId: string;
  fromScopeId: string;
  threadId: string;
  toTopicId: string;
  question: string;
  createdAt: string;
}

export interface ReviewEntry {
  at: string;
  answer: string;
  score: number;
  modelScore: number;
  overridden: boolean;
  right: string;
  missing: string;
}

/** One recall card per completed scope, scheduled by SM-2 (spec §5.6, §9.9). */
export interface RecallCard {
  id: string;
  courseId: string;
  topicId: string;
  scopeId: string;
  question: string;
  answerGuide: string;
  /** "practice": extra card added after a weak answer, aimed at what was missed. */
  kind?: "core" | "practice";
  /** For practice cards: the gap it targets, in a few words. */
  focus?: string;
  parentId?: string;
  ef: number;
  interval: number;
  reps: number;
  due: string;
  createdAt: string;
  history: ReviewEntry[];
}

export interface DB {
  courses: Course[];
  connections: Connection[];
  cards: RecallCard[];
}
