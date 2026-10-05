"use client";

import type { Connection, Course, RoutingSuggestion, Thread } from "./types";
import type { NextAction } from "./progress";

const ERROR_MARK = "\u0000ERROR:";

/** Session expired or signed out elsewhere: go to login and come back here afterwards. */
function toLogin(): never {
  const here = window.location.pathname + window.location.search;
  // Full page load on purpose: drops all client state tied to the old session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(here)}`);
  throw new Error("Signed out");
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 401) toLogin();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** POSTs and reads a streamed text response, reporting the accumulated text as it grows. */
export async function streamPost(url: string, body: unknown, onText: (text: string) => void, onResponse?: (res: Response) => void) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) toLogin();
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  onResponse?.(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    const i = text.indexOf(ERROR_MARK);
    onText(i >= 0 ? text.slice(0, i) : text);
  }
  const i = text.indexOf(ERROR_MARK);
  const error = i >= 0 ? text.slice(i + ERROR_MARK.length) : null;
  return { text: i >= 0 ? text.slice(0, i) : text, error, headers: res.headers };
}

export type CourseResponse = { course: Course; connections: Connection[]; dueCount: number };
export type CoursesResponse = { courses: Course[]; dueCount: number; nextDue: string | null; next: NextAction };
export type ThreadPatchResponse = { thread: Thread; connections: Connection[] };
export type { RoutingSuggestion };

export const coursePath = (courseId: string) => `/api/courses/${courseId}`;
export const scopePath = (courseId: string, topicId: string, scopeId: string) =>
  `/api/courses/${courseId}/topics/${topicId}/scopes/${scopeId}`;

export function relativeDay(iso: string) {
  const d = new Date(iso);
  const days = Math.round((d.getTime() - Date.now()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days < 7) return `in ${days} days`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
