/** Client helper: push an alert to the user's Telegram (if they connected a bot in Settings). */
import { supabase } from "./cloud";

export interface TelegramCfg { token: string; chatId: string; signals: boolean; trades: boolean; alerts: boolean; linkCode?: string; linked?: boolean }
/** a central CoinLens bot is configured on the server (one-tap connect) */
export const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT || "";
/** the 24/7 server scanner sends alerts, so the open tab must not send duplicates */
export const SERVER_ALERTS = process.env.NEXT_PUBLIC_SERVER_ALERTS === "1";
export const DEFAULT_TG: TelegramCfg = { token: "", chatId: "", signals: true, trades: true, alerts: true };

export async function sendTelegram(cfg: TelegramCfg | undefined, text: string): Promise<{ ok: boolean; error?: string }> {
  if (!cfg?.chatId || (!cfg.token && !BOT)) return { ok: false, error: "Telegram not connected" };
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (!cfg.token && supabase) { const { data } = await supabase.auth.getSession(); if (data.session) headers.authorization = `Bearer ${data.session.access_token}`; }
    const r = await fetch("/api/telegram", { method: "POST", headers, body: JSON.stringify({ token: cfg.token || undefined, chatId: cfg.chatId, text }) });
    return await r.json();
  } catch (e: any) {
    return { ok: false, error: e?.message || "network error" };
  }
}
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
