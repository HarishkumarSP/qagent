// Service-role Supabase client for the runner. Bypasses RLS: never expose this key to the browser.
import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

export const db = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
