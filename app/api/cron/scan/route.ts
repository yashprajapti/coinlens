import { NextResponse } from "next/server";
import { appUrl } from "@/lib/server/admin";
import { runScan } from "@/lib/server/scanner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
// run close to India / Asia (Binance blocks some US regions)
export const preferredRegion = ["bom1", "sin1", "hnd1"];

/** Called by a scheduler (GitHub Actions / cron-job.org) — protected by CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const u = new URL(req.url);
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") || u.searchParams.get("key") || "";
  if (!secret || given !== secret) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const r = await runScan(appUrl(req));
    return NextResponse.json({ ok: true, at: new Date().toISOString(), ...r });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 });
  }
}
export const POST = GET;
