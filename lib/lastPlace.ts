"use client";

import { useSyncExternalStore } from "react";

// Remembers the last page the learner was on (outside Review), so Review can
// offer "← Back to <that page>". Per tab, via sessionStorage.

const KEY = "np.lastPlace";

export interface Place {
  href: string;
  label: string;
}

export function rememberPlace(place: Place) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(place));
  } catch {}
}

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const noop = () => () => {};

/** The remembered place, or null (also during server render). */
export function useLastPlace(): Place | null {
  const raw = useSyncExternalStore(noop, read, () => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Place;
  } catch {
    return null;
  }
}
