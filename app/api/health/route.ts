import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which back-end services are configured (booleans only — never exposes a key). Used by Settings → System status. */
export async function GET() {
  const e = process.env;
  const supa = !!(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  let db: "ok" | "missing-tables" | "unreachable" | "not-configured" = "not-configured";
  if (supa) {
    try {
      const r = await fetch(`${e.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/signals?select=id&limit=1`, { headers: { apikey: e.NEXT_PUBLIC_SUPABASE_ANON_KEY!, Authorization: `Bearer ${e.NEXT_PUBLIC_SUPABASE_ANON_KEY}` }, signal: AbortSignal.timeout(5000), cache: "no-store" });
      db = r.ok ? "ok" : r.status === 404 || r.status === 400 ? "missing-tables" : "unreachable";
    } catch { db = "unreachable"; }
  }
  return NextResponse.json({
    accounts: supa, database: db,
    serverJobs: !!e.SUPABASE_SERVICE_ROLE_KEY, cronSecret: !!e.CRON_SECRET,
    claude: !!e.ANTHROPIC_API_KEY, gemini: !!e.GEMINI_API_KEY,
    telegram: !!e.TELEGRAM_BOT_TOKEN, push: !!(e.NEXT_PUBLIC_VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY),
    at: Date.now(),
  });
}
