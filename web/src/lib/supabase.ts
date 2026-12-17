import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Names of the missing VITE_ env vars (never their values). Empty when configured. */
export const missingSupabaseEnv: string[] = [
  !url && "VITE_SUPABASE_URL",
  !anonKey && "VITE_SUPABASE_ANON_KEY",
].filter((x): x is string => Boolean(x));

/** null when env vars are missing: the UI shows a warning instead of crashing. */
export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null;

/** For code that only runs once the app is configured (App renders a setup screen otherwise). */
export function sb(): SupabaseClient {
  if (!supabase) throw new Error(`Supabase is not configured (${missingSupabaseEnv.join(", ")})`);
  return supabase;
}
