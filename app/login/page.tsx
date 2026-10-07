import type { Metadata } from "next";
import { BASE_OPEN_GRAPH, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";
import { LoginForm } from "./LoginForm";

// Public sign-in page (the landing page at "/" carries the main search presence).
export const metadata: Metadata = {
  title: { absolute: `Sign in · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/login" },
  openGraph: { ...BASE_OPEN_GRAPH, title: `${SITE_NAME} · ${SITE_TAGLINE}`, description: SITE_DESCRIPTION, url: "/login" },
};

export default async function Page(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = one(sp.next);
  return (
    <>
      <LoginForm
        // Only same-site paths, so the login page can't be used as an open redirect.
        next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"}
        error={one(sp.error)}
        initialMode={one(sp.mode) === "signup" ? "signup" : "signin"}
      />
    </>
  );
}
