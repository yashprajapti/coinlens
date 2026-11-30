/**
 * 24/7 scanner (called by a scheduler every few minutes):
 *  1. finds NEW trend-breakout setups on every validated timeframe (30m → 1D, closed candles only) and stores them in `signals`
 *  2. follows every open signal to its real outcome (TP1 → stop to entry, TP2, stop, time exit) → live track record
 *  3. fires users' price alerts
 *  4. notifies each user (Telegram + phone push) for the coins / timeframes they chose
 */
import { COINS } from "../coins";
import type { Candle } from "../market";
import { SWING_TFS, type SwingTf } from "../swing";
import { liveSetups, tierInfo, tierOfSetup, type LiveSetup } from "../allSetups";
import { instOf } from "../strategies";
import { loadAiModels } from "../ai";
import { admin } from "./admin";
import { closedKlines, lastPrices } from "./klines";
import { esc, px, sendPush, sendTelegram, type PushPayload, type TgCfg } from "./notify";

export const DEFAULT_TFS = ["1h", "2h", "4h", "6h", "12h", "1d"];
export const CORE = ["BTC", "ETH", "BNB", "SOL", "XRP", "ADA", "DOGE", "AVAX", "LINK", "DOT", "TRX", "TON", "LTC", "BCH", "NEAR", "SUI", "APT", "ARB", "OP", "INJ", "PAXG"];
const FEE_R = (entry: number, risk: number) => (2 * 0.05 / 100) * entry / risk;
const pairOf = (s: string) => COINS.find((c) => c.symbol === s)?.pair ?? `${s}USDT`;

export interface SignalRow { id: string; symbol: string; tf: string; side: "LONG" | "SHORT"; tier: string; entry: number; stop: number; tp1: number; tp2: number; risk: number; bar_time: string; status: string; result_r: number | null; closed_at: string | null }

/** Replays price after the signal bar → current status (deterministic, recomputed every run). */
export function evaluate(c: Candle[], s: SignalRow): { status: string; r: number | null; closedAt: number | null } {
  const t0 = Date.parse(s.bar_time) / 1000;
  let i0 = c.findIndex((k) => k.time === t0);
  if (i0 < 0) return { status: s.status, r: s.result_r, closedAt: null };
  const info = tierInfo(s.tf, s.tier), RR = info.rr;
  const dir = s.side === "LONG" ? 1 : -1, H = info.H, fee = FEE_R(s.entry, s.risk);
  if (info.limitM) {
    // pullback (limit) entry: the trade only exists once price comes back to the entry
    let f = -1;
    for (let j = i0 + 1; j < c.length && j <= i0 + info.limitM; j++) {
      if (dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) return { status: "expired", r: 0, closedAt: c[j].time };
      if (dir === 1 ? c[j].low <= s.entry : c[j].high >= s.entry) { f = j; break; }
    }
    if (f < 0) return c.length - 1 - i0 >= info.limitM ? { status: "expired", r: 0, closedAt: c[Math.min(c.length - 1, i0 + info.limitM)].time } : { status: "open", r: null, closedAt: null };
    if (dir === 1 ? c[f].low <= s.stop : c[f].high >= s.stop) return { status: "sl", r: -1 - fee, closedAt: c[f].time };
    i0 = f;
  }
  let half = false, sl = s.stop;
  for (let j = i0 + 1; j < c.length && j <= i0 + H; j++) {
    const k = c[j];
    if (dir === 1 ? k.low <= sl : k.high >= sl) return half ? { status: "be", r: 0.5 * RR[0] - fee, closedAt: k.time } : { status: "sl", r: -1 - fee, closedAt: k.time };
    if (!half && (dir === 1 ? k.high >= s.tp1 : k.low <= s.tp1)) { half = true; sl = s.entry; }
    if (half && (dir === 1 ? k.high >= s.tp2 : k.low <= s.tp2)) return { status: "tp2", r: 0.5 * RR[0] + 0.5 * RR[1] - fee, closedAt: k.time };
  }
  if (c.length - 1 - i0 >= H) {
    const m = (dir * (c[i0 + H].close - s.entry)) / s.risk;
    return { status: "time", r: (half ? 0.5 * RR[0] + 0.5 * m : m) - fee, closedAt: c[i0 + H].time };
  }
  return { status: half ? "tp1" : "open", r: null, closedAt: null };
}

interface Profile { id: string; name: string | null; settings: any }
const wants = (p: Profile, sym: string, tf: string, tier: string) => {
  const a = p.settings?.auto ?? {};
  if (a.enabled === false) return false;
  const coins: string[] = a.coins?.length ? a.coins : CORE;
  const tfs: string[] = a.tfs?.length ? a.tfs : DEFAULT_TFS;
  return coins.includes(sym) && tfs.includes(tf) && (!a.strongOnly || tier.startsWith("strong") || tier.endsWith("strong"));
};

function signalText(s: SignalRow, app: string, m?: LiveSetup) {
  const d = s.side === "LONG" ? 1 : -1;
  const pct = (x: number) => `${(((x - s.entry) / s.entry) * 100).toFixed(1)}%`;
  const info = tierInfo(s.tf, s.tier);
  const limit = !!info.limitM;
  return [
    `${d === 1 ? "🟢" : "🔴"} <b>${esc(s.symbol)} ${s.side} · ${s.tf.toUpperCase()} · ${info.label}</b>`,
    m ? `<i>${esc(m.name)}</i>` : "",
    limit ? `${d === 1 ? "Buy" : "Sell"} LIMIT <b>${px(s.entry)}</b> — valid ${info.limitM} candles, cancel if not filled` : `Entry <b>${px(s.entry)}</b> (skip if price is already past ${px(s.entry + d * 0.35 * s.risk)})`,
    `Stop-loss <b>${px(s.stop)}</b> (${pct(s.stop)})`,
    `TP1 <b>${px(s.tp1)}</b> (${info.rr[0]}R) → book 50%, move SL to entry`,
    `TP2 <b>${px(s.tp2)}</b> (${info.rr[1]}R)`,
    m ? `<i>Tested out-of-sample: ${Math.round(m.stats.win * 100)}% reached TP1, ${m.stats.avgR >= 0 ? "+" : ""}${m.stats.avgR.toFixed(2)}R per trade (${m.stats.n} trades, fees incl.)</i>` : "",
    app ? `<a href="${app}/coin/${s.symbol}?tf=${s.tf}">Open chart</a>` : "",
  ].filter(Boolean).join("\n");
}
function updateText(s: SignalRow, status: string, r: number | null) {
  const head = `${s.symbol} ${s.side} · ${s.tf.toUpperCase()}`;
  const m: Record<string, string> = {
    tp1: `🎯 <b>${head}: TP1 hit</b> — book 50% and move your stop to entry (${px(s.entry)}). Risk-free now.`,
    tp2: `🏆 <b>${head}: TP2 hit</b> — trade closed at ${tierInfo(s.tf, s.tier).rr[1]}R. Result ${r! >= 0 ? "+" : ""}${r!.toFixed(2)}R.`,
    sl: `🛑 <b>${head}: stopped out</b> at ${px(s.stop)}. Result ${r!.toFixed(2)}R. Losses are part of the plan — next setup.`,
    be: `⚖️ <b>${head}: closed at entry</b> after TP1. Result +${r!.toFixed(2)}R.`,
    expired: `⌛ <b>${head}: limit not filled</b> — the pullback entry ${px(s.entry)} was never reached. No trade, no loss.`,
    time: `⏱ <b>${head}: time exit</b> — ${tierInfo(s.tf, s.tier).H} candles passed. Result ${r! >= 0 ? "+" : ""}${r!.toFixed(2)}R.`,
  };
  return m[status] ?? "";
}

export async function runScan(app: string) {
  await loadAiModels(app).catch(() => {}); // AI picks need the model file served from /public
  const db = admin();
  if (!db) throw new Error("Server alerts need SUPABASE_SERVICE_ROLE_KEY (and the Supabase URL).");
  const log: string[] = [];
  const { data: profs, error } = await db.from("profiles").select("id,name,settings").limit(10000);
  if (error) throw error;
  const profiles = (profs ?? []) as Profile[];

  // 1. which coins to scan: core 10 (public track record) + every coin a user picked
  const coins = new Set(CORE);
  profiles.forEach((p) => (p.settings?.auto?.coins ?? []).forEach((c: string) => coins.add(String(c).toUpperCase())));
  const list = [...coins].slice(0, 40);

  const candles: Record<string, Partial<Record<SwingTf, Candle[]>>> = {};
  const queue = [...list];
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const s = queue.shift()!;
      try {
        const got = await Promise.all(SWING_TFS.map((tf) => closedKlines(pairOf(s), tf, tf === "1d" ? 400 : 700).catch(() => undefined)));
        candles[s] = Object.fromEntries(SWING_TFS.map((tf, i) => [tf, got[i]]));
      } catch (e: any) { log.push(`${s}: ${e?.message ?? e}`); }
    }
  }));

  // 2. new signals
  const fresh: SignalRow[] = [];
  const meta = new Map<string, LiveSetup>();
  for (const s of Object.keys(candles)) {
    for (const tf of SWING_TFS) {
      const c = candles[s][tf], day = candles[s]["1d"];
      if (!c || !day || c.length < 200) continue;
      const sig = liveSetups(c, day, tf, instOf(s)).filter((x) => x.barsAgo <= 1)[0];
      if (!sig) continue;
      const tier = tierOfSetup(sig);
      const row: SignalRow = {
        id: `${s}:${tf}:${sig.key}:${sig.time}`, symbol: s, tf, side: sig.dir === 1 ? "LONG" : "SHORT", tier,
        entry: sig.entry, stop: sig.stop, tp1: sig.tp1, tp2: sig.tp2, risk: sig.risk, bar_time: new Date(sig.time * 1000).toISOString(), status: "open", result_r: null, closed_at: null,
      };
      meta.set(row.id, sig);
      const ins = await db.from("signals").insert(row);
      if (!ins.error) fresh.push(row);
      else if (ins.error.code !== "23505") log.push(`insert ${row.id}: ${ins.error.message}`);
    }
  }

  // 3. follow open signals to their outcome
  const updates: { row: SignalRow; status: string; r: number | null }[] = [];
  const { data: open } = await db.from("signals").select("*").in("status", ["open", "tp1"]).limit(500);
  for (const row of (open ?? []) as SignalRow[]) {
    let c = candles[row.symbol]?.[row.tf as SwingTf];
    if (!c) { try { c = await closedKlines(pairOf(row.symbol), row.tf, 400); } catch { continue; } }
    const ev = evaluate(c, row);
    if (ev.status !== row.status) {
      await db.from("signals").update({ status: ev.status, result_r: ev.r, closed_at: ev.closedAt ? new Date(ev.closedAt * 1000).toISOString() : null, updated_at: new Date().toISOString() }).eq("id", row.id);
      updates.push({ row, status: ev.status, r: ev.r });
    }
  }

  // 4. price alerts
  const alertPairs = new Set<string>();
  profiles.forEach((p) => (p.settings?.alerts ?? []).forEach((a: any) => { if (!a.fired) alertPairs.add(pairOf(a.symbol)); }));
  const prices = alertPairs.size ? await lastPrices([...alertPairs]).catch(() => ({} as Record<string, number>)) : {};

  // 5. deliver
  let tg = 0, push = 0;
  for (const p of profiles) {
    const t: TgCfg = p.settings?.telegram ?? {};
    const subs: any[] = p.settings?.push ?? [];
    const msgs: { html: string; push: PushPayload; kind: "signals" | "alerts" }[] = [];
    for (const s of fresh) if (wants(p, s.symbol, s.tf, s.tier)) msgs.push({ kind: "signals", html: signalText(s, app, meta.get(s.id)), push: { title: `${s.side === "LONG" ? "🟢" : "🔴"} ${s.symbol} ${s.side} · ${s.tf.toUpperCase()}`, body: `${tierInfo(s.tf, s.tier).label} — entry ${px(s.entry)}, SL ${px(s.stop)}, TP1 ${px(s.tp1)}`, url: `/coin/${s.symbol}?tf=${s.tf}`, tag: s.id } });
    for (const u of updates) if (wants(p, u.row.symbol, u.row.tf, u.row.tier)) { const h = updateText(u.row, u.status, u.r); if (h) msgs.push({ kind: "signals", html: h, push: { title: `${u.row.symbol} ${u.row.side} · ${u.status.toUpperCase()}`, body: h.replace(/<[^>]+>/g, ""), url: `/results`, tag: u.row.id + u.status } }); }
    // price alerts
    const alerts: any[] = p.settings?.alerts ?? [];
    let changed = false;
    for (const a of alerts) {
      if (a.fired) continue;
      const price = prices[pairOf(a.symbol)];
      if (!price) continue;
      if (a.op === "above" ? price >= a.price : price <= a.price) {
        a.fired = true; changed = true;
        msgs.push({ kind: "alerts", html: `🔔 <b>${esc(a.symbol)}</b> is ${a.op} <b>${px(a.price)}</b> — now ${px(price)}`, push: { title: `🔔 ${a.symbol} ${a.op} ${px(a.price)}`, body: `Now ${px(price)}`, url: `/coin/${a.symbol}`, tag: a.id } });
      }
    }
    let keep = subs;
    for (const m of msgs) {
      if (t[m.kind] !== false && (await sendTelegram(t, m.html))) tg++;
      const r = await sendPush(keep, m.push);
      push += r.sent; keep = r.keep;
    }
    if (changed || keep.length !== subs.length) {
      const { data: cur } = await db.from("profiles").select("settings").eq("id", p.id).single();
      const st = { ...(cur?.settings ?? {}) };
      if (changed) st.alerts = (st.alerts ?? []).map((a: any) => (alerts.find((x) => x.id === a.id)?.fired ? { ...a, fired: true } : a));
      if (keep.length !== subs.length) st.push = keep;
      await db.from("profiles").update({ settings: st }).eq("id", p.id);
    }
  }
  return { scanned: Object.keys(candles).length, newSignals: fresh.map((s) => s.id), outcomes: updates.map((u) => `${u.row.id}→${u.status}`), telegram: tg, push, users: profiles.length, log };
}
