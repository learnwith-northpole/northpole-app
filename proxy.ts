import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/supabase/env";

// Refreshes the Supabase session cookie on every request, serves the landing
// page at "/" to signed-out visitors, and sends them to /login for app pages. This is an optimistic check only: route handlers verify
// the user again, and row-level security enforces ownership in the database.

const PUBLIC = ["/login", "/auth"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!supabaseConfigured()) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC.some((p) => path === p || path.startsWith(`${p}/`));

  // "/" is the landing page for visitors and the dashboard for learners: the
  // URL stays "/", which is what search engines index.
  if (path === "/" && !data?.claims) {
    const landing = NextResponse.rewrite(new URL("/welcome", request.url), { request });
    response.cookies.getAll().forEach((c) => landing.cookies.set(c));
    return landing;
  }
  // The landing page lives at "/" only.
  if (path === "/welcome") return NextResponse.redirect(new URL("/", request.url));

  if (!data?.claims && !isPublic && !path.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = path === "/" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  if (data?.claims && path === "/login") {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  // Skipped: static assets, crawler files (robots.txt, sitemap.xml) and the
  // analytics relay (/ingest) - none of them need a session.
  matcher: ["/((?!_next/static|_next/image|ingest|robots.txt|sitemap.xml|favicon.svg|icon.svg|icon-logo.svg|.*\\.(?:png|jpg|jpeg|gif|webp|ico)$).*)"],
};
