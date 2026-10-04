// Data model for the dogfooding build (spec §3, §5.3–5.6, §9.2).
// Stored in Supabase (supabase/migrations): one jsonb document per course.

export type Aptitude = "beginner" | "intermediate" | "advanced";

export type ScopeStatus = "not_started" | "in_progress" | "done" | "known";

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
