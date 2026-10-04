import { CourseHome } from "../CourseHome";

export default async function Page(props: PageProps<"/course/[courseId]/edit">) {
  const { courseId } = await props.params;
  return <CourseHome courseId={courseId} edit />;
}
