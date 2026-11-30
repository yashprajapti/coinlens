/** Server-side delivery: Telegram (user's own bot or the CoinLens bot) + Web Push to phones/desktops. */
import webpush from "web-push";

export interface TgCfg { token?: string; chatId?: string; signals?: boolean; trades?: boolean; alerts?: boolean }

export async function sendTelegram(cfg: TgCfg | undefined, html: string): Promise<boolean> {
  const token = cfg?.token || process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !cfg?.chatId) return false;
  try {
    const r = await fetch(`${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.chatId, text: html.slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok;
  } catch { return false; }
}

let vapidReady: boolean | null = null;
function vapid() {
  if (vapidReady !== null) return vapidReady;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (vapidReady = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:alerts@coinlens.app", pub, priv);
  return (vapidReady = true);
}
export const pushReady = () => vapid();

export interface PushPayload { title: string; body: string; url?: string; tag?: string }
/** Sends to every subscription; returns the subscriptions that are still valid (expired ones are dropped). */
export async function sendPush(subs: any[] | undefined, p: PushPayload): Promise<{ sent: number; keep: any[] }> {
  if (!subs?.length || !vapid()) return { sent: 0, keep: subs ?? [] };
  let sent = 0;
  const keep: any[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s, JSON.stringify(p), { TTL: 3600, urgency: "high" });
      sent++; keep.push(s);
    } catch (e: any) {
      if (e?.statusCode !== 404 && e?.statusCode !== 410) keep.push(s); // gone → drop
    }
  }));
  return { sent, keep };
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const px = (x: number) => (x >= 1000 ? x.toLocaleString("en-US", { maximumFractionDigits: 2 }) : x >= 1 ? x.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") : x.toPrecision(4));
