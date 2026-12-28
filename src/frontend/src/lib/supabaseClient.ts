import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local and fill in your Supabase project's values.",
  );
}

/**
 * Read before the client exists, because it clears the address and announces
 * the recovery only once, which can be before the app is listening.
 */
export const openedFromResetLink = /[#&]type=recovery(&|$)/.test(
  globalThis.location?.hash ?? "",
);

export const supabase = createClient(url, anonKey);
