import { createClient } from "@supabase/supabase-js";

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

let supabaseUrl = rawUrl.trim();
if (supabaseUrl) {
  try {
    // If the configured URL has a path like /rest/v1/ of a Kong gateway,
    // we must extract the root origin so that Supabase JS client constructs correct paths (/auth/v1, /rest/v1 etc)
    const parsed = new URL(supabaseUrl);
    supabaseUrl = parsed.origin;
  } catch (err) {
    // Fallback regex cleanup if URL parsing fails
    supabaseUrl = supabaseUrl.replace(/\/rest\/v1\/?$/, "");
  }
}

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase credentials are missing from the environment variables.");
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

