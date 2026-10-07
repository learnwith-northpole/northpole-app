"use client";

import { useState } from "react";
import { Button, ErrorNote, Label, Wordmark } from "@/components/ui";
import { createClient } from "@/lib/supabase/browser";
import { supabaseConfigured } from "@/lib/supabase/env";
import { track } from "@/lib/analytics";

type Mode = "signin" | "signup";

// Stock footage for the side panel: "A Person Holding a Pen and Notebook" by
// Mikhail Nilov, Pexels free license (https://www.pexels.com/video/6931251/).
const VIDEO = "https://videos.pexels.com/video-files/30592298/13100006_1920_1080_24fps.mp4";
const POSTER = "https://images.pexels.com/videos/30592298/smart-car-30592298.jpeg?auto=compress&w=1260&h=750&dpr=2";

/** Email + password accounts (Supabase Auth). Each account sees only its own courses. */
export function LoginForm({ next, error: initialError, initialMode = "signin" }: { next: string; error?: string; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        track("logged_in", { method: "password" });
        // Full navigation so the server sees the new session cookie.
        window.location.assign(next);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      track("signed_up", { method: "password", confirmation_required: !data.session });
      if (data.session) {
        window.location.assign(next);
        return;
      }
      // Email confirmation is on: the session starts when they click the link.
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  }

  /** Google via Supabase OAuth; /auth/confirm exchanges the returned code for a session. */
  async function google() {
    track("logged_in", { method: "google" });
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
    });
    // On success the browser is already navigating to Google.
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      {/* Left: brand, headline, form */}
      <div className="flex flex-col px-6 py-6 md:px-12 md:py-8">
        <Wordmark />

        <div className="flex flex-1 flex-col items-center justify-center py-12">
          <div className="w-full max-w-[400px]">
            <h1 className="text-center font-serif text-[38px] font-semibold leading-[1.1] tracking-tight md:text-[46px]">
              AI conversations disappear.
              <br />
              <span className="text-accent">Knowledge shouldn&apos;t.</span>
            </h1>
            <p className="mt-4 text-center font-serif text-[17px] text-muted">A structured way to learn anything with AI.</p>

            <div className="mt-10">
              {!supabaseConfigured() ? (
                <ErrorNote message="Supabase isn't configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local and restart the dev server." />
              ) : sent ? (
                <div className="rounded-[8px] border border-line bg-surface p-7 text-center">
                  <h2 className="font-serif text-[22px] font-semibold">Check your inbox</h2>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
                    We sent a confirmation link to <span className="text-ink">{email}</span>. Open it to finish creating your account.
                  </p>
                  <button
                    onClick={() => (setSent(false), switchMode("signin"))}
                    className="mt-5 text-[13.5px] text-accent hover:underline underline-offset-2 cursor-pointer"
                  >
                    Back to sign in
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} className="rounded-[8px] border border-line bg-surface p-7">
                  <Label>{mode === "signin" ? "Sign in" : "Create account"}</Label>

                  <button
                    type="button"
                    onClick={google}
                    disabled={busy}
                    className="mt-5 flex h-10 w-full items-center justify-center gap-2.5 rounded-[6px] border border-line bg-surface text-[14px] font-medium hover:border-[#cfccc3] disabled:opacity-50 cursor-pointer"
                  >
                    <GoogleIcon />
                    Continue with Google
                  </button>

                  <div className="mt-5 flex items-center gap-3" aria-hidden>
                    <span className="h-px flex-1 bg-line" />
                    <span className="text-[11px] uppercase tracking-[0.08em] text-muted">or</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>

                  <label className="mt-5 block text-[13px] text-muted" htmlFor="email">
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-[6px] border border-line bg-bg px-3 text-[15px] outline-none focus:border-accent"
                  />

                  <label className="mt-4 block text-[13px] text-muted" htmlFor="password">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signin" ? "current-password" : "new-password"}
                      required
                      minLength={mode === "signup" ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10 w-full rounded-[6px] border border-line bg-bg pl-3 pr-11 text-[15px] outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      title={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[6px] text-muted hover:text-ink cursor-pointer"
                    >
                      <EyeIcon off={showPassword} />
                    </button>
                  </div>
                  {mode === "signup" && <p className="mt-1.5 text-[12px] text-muted">At least 8 characters.</p>}

                  {error && (
                    <div className="mt-4">
                      <ErrorNote message={error} />
                    </div>
                  )}

                  <Button type="submit" variant="primary" disabled={busy} className="mt-6 h-10 w-full">
                    {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}
                  </Button>

                  <p className="mt-5 text-center text-[13.5px] text-muted">
                    {mode === "signin" ? "New to NorthPole? " : "Already have an account? "}
                    <button
                      type="button"
                      onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
                      className="text-accent hover:underline underline-offset-2 cursor-pointer"
                    >
                      {mode === "signin" ? "Create an account" : "Sign in"}
                    </button>
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: rounded footage panel, desktop only */}
      <div className="hidden p-5 lg:block">
        <div className="relative h-full min-h-[560px] overflow-hidden rounded-[20px] border border-line bg-[#e9e6de]">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote poster; also the reduced-motion fallback */}
          <img src={POSTER} alt="A learner studying with a laptop and handwritten notes - learning with NorthPole" className="absolute inset-0 h-full w-full object-cover" />
          <video
            src={VIDEO}
            poster={POSTER}
            autoPlay
            muted
            loop
            playsInline
            aria-hidden
            className="absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
          />
        </div>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}
