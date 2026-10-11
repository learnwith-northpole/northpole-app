import type { Metadata } from "next";
import { Notebooks } from "@/components/Notebooks";

export const metadata: Metadata = { title: "Notebooks", robots: { index: false, follow: false } };

export default function Page() {
  return <Notebooks />;
}
