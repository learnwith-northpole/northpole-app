import { CourseHome } from "./CourseHome";

export default async function Page(props: PageProps<"/course/[courseId]">) {
  const { courseId } = await props.params;
  return <CourseHome courseId={courseId} />;
}
