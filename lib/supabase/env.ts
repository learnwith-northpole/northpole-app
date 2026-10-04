// Supabase now issues "publishable" keys (sb_publishable_…); older projects
// have an "anon" key. Either works with the client libraries.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY;
