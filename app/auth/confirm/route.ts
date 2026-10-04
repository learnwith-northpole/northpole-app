import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing point for the sign-up confirmation email. Supabase sends either a
 * PKCE `code` or a `token_hash` + `type`, depending on the email template.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const nextParam = url.searchParams.get("next") ?? "/";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let error: string | null = url.searchParams.get("error_description");
  if (!error && code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code).then((r) => ({ error: r.error?.message ?? null })));
  } else if (!error && tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }).then((r) => ({ error: r.error?.message ?? null })));
  } else if (!error) {
    error = "This confirmation link is incomplete.";
  }

  if (error) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(`${error} Try signing in, or create the account again.`)}`, url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
