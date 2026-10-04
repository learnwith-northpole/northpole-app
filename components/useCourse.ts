"use client";

import { useCallback, useEffect, useState } from "react";
import { api, coursePath, type CourseResponse } from "@/lib/client";

export function useCourse(courseId: string) {
  const [data, setData] = useState<CourseResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(
    () => api<CourseResponse>(coursePath(courseId)).then(setData, (e) => setError(e.message)),
    [courseId],
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, setData, error, reload };
}
