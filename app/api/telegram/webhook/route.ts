import { NextResponse } from "next/server";
import { admin, appUrl } from "@/lib/server/admin";
import { sendTelegram } from "@/lib/server/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The CoinLens Telegram bot: "/start <code>" links a chat to a CoinLens account (one tap from Settings). */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || process.env.CRON_SECRET;
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const upd = await req.json().catch(() => ({}));
  const msg = upd?.message;
  const chatId = msg?.chat?.id ? String(msg.chat.id) : "";
  const text: string = msg?.text || "";
  if (!chatId) return NextResponse.json({ ok: true });
  const db = admin();
  const code = text.match(/^\/start\s+([A-Za-z0-9_-]{8,64})/)?.[1];
  if (code && db) {
    const { data } = await db.from("profiles").select("id,name,settings").filter("settings->telegram->>linkCode", "eq", code).limit(1);
    const p = data?.[0];
    if (p) {
      const st = { ...(p.settings ?? {}) };
      st.telegram = { signals: true, trades: true, alerts: true, ...(st.telegram ?? {}), chatId, linked: true, token: "" };
      await db.from("profiles").update({ settings: st }).eq("id", p.id);
      await sendTelegram({ chatId }, `✅ <b>Connected, ${p.name?.split(" ")[0] ?? "trader"}!</b>\nCoinLens will message you here when a setup fires on your coins, when TP1 / stop is hit, and when your price alerts trigger.\n\nManage alerts: ${appUrl(req)}/settings?tab=alerts`);
      return NextResponse.json({ ok: true });
    }
    await sendTelegram({ chatId }, "That link has expired. Open CoinLens → Settings → Alerts and tap <b>Connect Telegram</b> again.");
    return NextResponse.json({ ok: true });
  }
  if (/^\/start/.test(text)) await sendTelegram({ chatId }, `👋 This is the CoinLens alerts bot.\nTo connect, open CoinLens → Settings → Alerts & Telegram and tap <b>Connect Telegram</b>.\n${appUrl(req)}/settings?tab=alerts`);
  else if (/^\/stop/.test(text) && db) {
    const { data } = await db.from("profiles").select("id,settings").filter("settings->telegram->>chatId", "eq", chatId).limit(5);
    for (const p of data ?? []) await db.from("profiles").update({ settings: { ...p.settings, telegram: { ...(p.settings?.telegram ?? {}), chatId: "", linked: false } } }).eq("id", p.id);
    await sendTelegram({ chatId }, "🔕 Alerts stopped. Reconnect any time from Settings.");
  }
  return NextResponse.json({ ok: true });
}
