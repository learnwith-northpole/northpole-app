# NorthPole

A structured learning tool: AI conversations disappear, knowledge shouldn't.
This is the founder dogfooding build of the MVP described in `NorthPole.docx` (v1.1).

## Run it

```bash
cp .env.example .env.local   # then paste your Gemini API key
npm install
npm run dev                  # http://localhost:3000
```

Without `GEMINI_API_KEY` (or `GEMINI_API_KEYS`) the app runs in **demo mode** with placeholder content, so you can click through every flow.
For rigorous testing without hitting quota walls, configure multiple API keys from 2-3 Google accounts using `GEMINI_API_KEYS="key1,key2,key3"` in `.env.local`. NorthPole automatically rotates requests across keys and fails over instantly if an account hits its daily or RPM limit.
Model IDs live in `.env.local` (`NORTHPOLE_MODEL_FAST/BEST/EMBED`); if a banner says a model isn't available, check
https://ai.google.dev/gemini-api/docs/models and update them.

## Accounts and data (Supabase)

Each user signs up with email + password and only ever sees their own courses.

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → run `supabase/migrations/0001_init.sql`, then `0002_thread_images.sql`, then `0003_generated_images.sql`. These create the
   tables, the private image bucket, and the row-level security policies that keep every account's data private.
3. **Project Settings → API Keys**: copy the project URL and the publishable key into `.env.local`
   (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
4. **Authentication → URL Configuration**: Site URL `http://localhost:3000`; add
   `http://localhost:3000/auth/confirm` (and your deployed URL's `/auth/confirm` later) to Redirect URLs.
5. Optional - **Sign in with Google**: in Google Cloud Console create an OAuth client (Web application) with
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret into
   **Authentication → Sign In / Providers → Google**.
6. Optional - **Branded emails**: paste `supabase/templates/confirm-signup.html` into
   **Authentication → Emails → Templates → Confirm signup**. A custom sender name needs your own SMTP
   (**Authentication → Emails → SMTP Settings**); Gmail with an app password works for small tests.
7. Restart `npm run dev`, create your account, and use **Import** on the dashboard to bring over
   progress saved in `.data/northpole.json` before accounts existed.

## Where the spec lives in the code

| Spec | Code |
| --- | --- |
| Data model: Course → Topic → Scope → Thread, Connections, RecallCards (§3) | `lib/types.ts` |
| Prompts, concept-scope validation (§5.3) | `lib/prompts.ts` |
| Model tiering + demo mode (§9.3) | `lib/ai.ts`, `lib/gemini.ts` |
| SM-2 scheduling (§9.9) | `lib/sm2.ts` |
| "What's next" priority queue (§6) | `lib/progress.ts` |
| Routing by embeddings → Connections (§5.1, §5.4) | `app/api/courses/.../threads/route.ts` |
| Topic page (§4.4) | `components/topic/` |
| Design language (§13) | `app/globals.css` |
| Storage, auth, row-level security | `lib/store.ts`, `lib/supabase/`, `proxy.ts`, `supabase/migrations/` |
