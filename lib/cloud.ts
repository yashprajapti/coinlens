/**
 * Supabase client. With NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY set, accounts,
 * watchlists, paper trades, strategies and setup journals live in Postgres behind Row Level
 * Security. Without keys the app runs in a browser-only demo mode.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "coinlens-auth" },
      })
    : null;

export const cloudEnabled = !!supabase;
