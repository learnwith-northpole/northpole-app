import type { NoteLink } from "./types";

// Links inside notes. In the text a link is a token, "#[Rise to power › Coup
// of 18 Brumaire]", that reads naturally while writing; the note's `links`
// list says where each label points. Shared by the browser and the API.

export const LINK_TOKEN = /#\[([^[\]\n]{1,160})\]/g;
export const MAX_NOTE_LINKS = 12;

export const linkKey = (l: Pick<NoteLink, "courseId" | "topicId" | "scopeId">) => [l.courseId, l.topicId ?? "", l.scopeId ?? ""].join("/");

/** The token for a label, with brackets (which would end the token) swapped out. */
export const linkToken = (label: string) => `#[${label.replace(/[[\]\n]/g, " ").trim()}]`;

/** Labels used as tokens in the text. */
export function tokenLabels(text: string) {
  return new Set([...text.matchAll(LINK_TOKEN)].map((m) => m[1]));
}

/** The links whose token is still in the text (deleting the token removes the link). */
export function linksInText(text: string, links: NoteLink[] = []) {
  const used = tokenLabels(text);
  const seen = new Set<string>();
  return links.filter((l) => used.has(l.label) && !seen.has(l.label) && seen.add(l.label));
}

/** Where a link opens: the target course's notebook, at the topic or concept. */
export function notebookHref(target: Pick<NoteLink, "courseId" | "topicId" | "scopeId">, noteId?: string) {
  const focus = target.topicId ? `focus=${target.topicId}${target.scopeId ? `.${target.scopeId}` : ""}` : "";
  const note = noteId ? `note=${noteId}` : "";
  const q = [focus, note].filter(Boolean).join("&");
  return `/course/${target.courseId}/notebook${q ? `?${q}` : ""}`;
}

/** Note text with link tokens as plain "#label" (snippets, exports). */
export const plainNote = (text: string) => text.replace(LINK_TOKEN, (_, label: string) => `#${label}`);
