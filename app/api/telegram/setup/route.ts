import { NextResponse } from "next/server";
import { appUrl } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One-time: point the CoinLens bot's webhook at this site. Open /api/telegram/setup?key=CRON_SECRET once after deploying. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (!process.env.CRON_SECRET || u.searchParams.get("key") !== process.env.CRON_SECRET) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ ok: false, error: "Set TELEGRAM_BOT_TOKEN first." }, { status: 400 });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || process.env.CRON_SECRET;
  const hook = `${appUrl(req)}/api/telegram/webhook`;
  const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: hook, secret_token: secret, allowed_updates: ["message"] }) }).then((x) => x.json());
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then((x) => x.json());
  return NextResponse.json({ ok: !!r.ok, webhook: hook, telegram: r, bot: me?.result?.username ? `@${me.result.username} → set NEXT_PUBLIC_TELEGRAM_BOT=${me.result.username}` : me });
}
