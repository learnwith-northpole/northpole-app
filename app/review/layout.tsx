import type { Metadata } from "next";

// Private review queue: keep it out of search results.
export const metadata: Metadata = { title: "Review", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
