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
  /** The passage the learner selected and asked about. */
  quote?: Quote;
  /** Courses, topics or concepts the learner referenced with # in this question. */
  refs?: Ref[];
}

/** A part of the learner's own learning, referenced with # (a course, topic or concept). */
export interface Ref {
  courseId: string;
  topicId?: string;
  scopeId?: string;
  /** Titles when referenced, outermost first: [course, topic?, concept?]. */
  path: string[];
}

/** A passage the learner selected (in the lesson, an answer or a note) to ask about or note down. */
export interface Quote {
  text: string;
  source: "lesson" | "answer" | "note";
  /** The paragraph around the selection, so the model reads it in context. */
  context?: string;
}

/**
 * A link from a note to another part of the learner's learning: a whole
 * course, a topic, or one concept. It sits in the note text as "#[label]".
 */
export interface NoteLink {
  label: string;
  courseId: string;
  topicId?: string;
  scopeId?: string;
}

/** A link the AI thinks a note should have; the learner keeps or dismisses it. */
export interface NoteSuggestion extends NoteLink {
  reason: string;
}

/** A learner's own note on a scope: saved as written, never sent to the AI. */
export interface Note {
  id: string;
  text: string;
  images?: string[];
  quote?: Quote;
  links?: NoteLink[];
  /** undefined = not looked for yet; [] = nothing fitting. */
  suggestions?: NoteSuggestion[];
  createdAt: string;
  updatedAt?: string;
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
  /** Length, e.g. "8:12". */
  duration?: string;
}

/** Videos picked for one section of a lesson (the first explanation, or one "Explain more"), best first. */
export interface SectionVideos {
  /** The search that found them, written from the section's text. */
  query: string;
  videos: Video[];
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
  /** The learner's notes (absent on scopes saved before notes existed). */
  notes?: Note[];
  state?: CompactState;
  /** Sources given to the model when it explained this scope (cited inline as [n]). */
  sources?: Source[];
  /** Legacy: title-based videos from before per-section videos (no longer shown). */
  videos?: Video[];
  /** Videos for the first explanation; undefined = not looked up yet. */
  watch?: SectionVideos;
  /** Videos for each "Explain more" section, keyed by its index in `more`. */
  watchMore?: Record<string, SectionVideos>;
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

/**
 * An edge in the learner's knowledge graph. `courseId` is the course it comes
 * from; `toCourseId` is set when it points into another course.
 *  - (no via): a thread connected to another topic (spec §5.1, §5.4)
 *  - "reference": a # reference in a question
 *  - "note": a #[link] in a note (`noteId`)
 *  - "suggested": an AI-suggested topic link, not yet kept (`dismissed` once declined)
 *  - "linked": an AI suggestion the learner kept
 */
export interface Connection {
  id: string;
  courseId: string;
  fromTopicId: string;
  /** "" when the edge starts at the topic itself (map links). */
  fromScopeId: string;
  /** "" when it doesn't come from a thread. */
  threadId: string;
  /** Absent when it points at a whole course. */
  toTopicId?: string;
  toCourseId?: string;
  toScopeId?: string;
  via?: "reference" | "note" | "suggested" | "linked";
  noteId?: string;
  /** Why the AI suggested it. */
  reason?: string;
  dismissed?: boolean;
  /** "Course › Topic (› Concept)" where it comes from, for showing it in another course. */
  fromTitle?: string;
  /** The question, or a snippet of the note. */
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
