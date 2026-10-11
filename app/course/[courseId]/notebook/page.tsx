import type { Metadata } from "next";
import { Notebook } from "@/components/Notebook";

export const metadata: Metadata = { title: "Notebook" };

export default async function Page(props: PageProps<"/course/[courseId]/notebook">) {
  const { courseId } = await props.params;
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <Notebook courseId={courseId} focus={one(sp.focus)} noteId={one(sp.note)} />;
}
