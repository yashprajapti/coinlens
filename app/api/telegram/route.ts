import { NextResponse } from "next/server";
import { admin, userFromRequest } from "@/lib/server/admin";

export const runtime = "nodejs";

/** Sends a Telegram message with the user's own bot (token + chat id come from their settings). */
export async function POST(req: Request) {
  try {
    let { token, chatId, text } = (await req.json()) as { token?: string; chatId?: string; text?: string };
    // CoinLens bot mode: no user token → use the server bot, but only for the signed-in user's own linked chat
    if (!token && process.env.TELEGRAM_BOT_TOKEN) {
      const u = await userFromRequest(req);
      if (!u) return NextResponse.json({ ok: false, error: "Sign in to send alerts." }, { status: 401 });
      const { data } = await admin()!.from("profiles").select("settings").eq("id", u.id).single();
      chatId = data?.settings?.telegram?.chatId;
      token = process.env.TELEGRAM_BOT_TOKEN;
      if (!chatId) return NextResponse.json({ ok: false, error: "Telegram isn't linked yet — tap Connect Telegram in Settings." }, { status: 400 });
    }
    if (!token || !chatId || !text) return NextResponse.json({ ok: false, error: "Bot token, chat ID and text are required." }, { status: 400 });
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) return NextResponse.json({ ok: false, error: "That doesn't look like a bot token (it should be like 123456:ABC…)." }, { status: 400 });
    const r = await fetch(`${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true }),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) return NextResponse.json({ ok: false, error: j.description || `Telegram error ${r.status}` }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Could not reach Telegram" }, { status: 502 });
  }
}
