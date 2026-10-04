"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { RoadmapEditor } from "@/components/RoadmapEditor";
import { ErrorNote, Spinner } from "@/components/ui";
import { useCourse } from "@/components/useCourse";
import { resumePoint } from "@/lib/progress";

/** Draft courses show the roadmap editor; active courses jump to where you left off. */
export function CourseHome({ courseId, edit = false }: { courseId: string; edit?: boolean }) {
  const router = useRouter();
  const { data, error } = useCourse(courseId);
  const course = data?.course;

  useEffect(() => {
    if (course && course.status === "active" && !edit) {
      const resume = resumePoint(course);
      router.replace(`/course/${course.id}/${(resume?.topic ?? course.topics[0]).id}`);
    }
  }, [course, edit, router]);

  return (
    <AppShell course={course} dueCount={data?.dueCount}>
      <div className="flex-1 overflow-y-auto">
        {error && (
          <div className="p-10">
            <ErrorNote message={error} />
          </div>
        )}
        {!course && !error && (
          <div className="p-10 text-muted">
            <Spinner />
          </div>
        )}
        {course && (course.status === "draft" || edit) && <RoadmapEditor course={course} />}
      </div>
    </AppShell>
  );
}
