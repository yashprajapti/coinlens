/** Server-only Supabase client with the service-role key (bypasses RLS). Never import this in client code. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null | undefined;
export function admin(): SupabaseClient | null {
  if (cached !== undefined) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  cached = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return cached;
}

/** The signed-in user behind a request (Authorization: Bearer <supabase access token>) */
export async function userFromRequest(req: Request) {
  const a = admin();
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!a || !jwt) return null;
  const { data } = await a.auth.getUser(jwt);
  return data.user ?? null;
}

export const appUrl = (req?: Request) => process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || (req ? new URL(req.url).origin : "");
