import type { Metadata } from "next";
import { KnowledgeMap } from "@/components/graph/KnowledgeMap";

export const metadata: Metadata = { title: "Knowledge map", robots: { index: false, follow: false } };

export default function Page() {
  return <KnowledgeMap />;
}
