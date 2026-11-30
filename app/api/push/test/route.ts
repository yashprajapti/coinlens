import { NextResponse } from "next/server";
import { pushReady, sendPush } from "@/lib/server/notify";

export const runtime = "nodejs";

/** Sends a test notification to the subscription the browser just created. */
export async function POST(req: Request) {
  if (!pushReady()) return NextResponse.json({ ok: false, error: "Phone notifications aren't configured on the server yet (VAPID keys missing)." }, { status: 400 });
  const { sub } = await req.json().catch(() => ({}));
  if (!sub?.endpoint) return NextResponse.json({ ok: false, error: "No subscription" }, { status: 400 });
  const r = await sendPush([sub], { title: "✅ CoinLens notifications are on", body: "You'll get setups, TP1 / stop updates and price alerts here — even when CoinLens is closed.", url: "/dashboard", tag: "test" });
  return NextResponse.json({ ok: r.sent > 0, error: r.sent ? undefined : "The browser rejected the push." });
}
