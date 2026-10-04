import { TopicView } from "@/components/topic/TopicView";

export default async function Page(props: PageProps<"/course/[courseId]/[topicId]">) {
  const { courseId, topicId } = await props.params;
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <TopicView
      key={`${topicId}:${one(sp.scope) ?? ""}:${one(sp.thread) ?? ""}`}
      courseId={courseId}
      topicId={topicId}
      initialScopeId={one(sp.scope)}
      focusThreadId={one(sp.thread)}
    />
  );
}
