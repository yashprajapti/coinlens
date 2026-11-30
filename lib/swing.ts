/**
 * CoinLens Trend Engine (v6) — the only setup kept for live trade calls, on every timeframe 30m → 1D.
 *
 * Research (Binance data, 10 coins: BTC ETH BNB SOL XRP ADA DOGE AVAX LINK DOT, fees 0.05%/side, walk-forward):
 *   LONG  = daily close > EMA50 > EMA200, and a candle CLOSES above the previous N-bar high (first close above),
 *           volume at least its 20-bar average.   SHORT = the mirror image.
 *   Stop  = k × ATR(14).  TP1 = 0.8R (bank 50%, stop → entry).  TP2 = 4R.  Time exit after H bars.
 * N, H and k are chosen per timeframe on the first 60% of history and judged on the last 40% (SWING_STATS).
 * Strongest out-of-sample: 2H (66% reached TP1, +0.24R), 6H, 12H, 1D; thinner edges on 30m / 1H / 4H-good.
 * 5m and 15m breakouts lost money after fees on every setting, so those charts borrow the nearest 1H / 4H setup
 * and show a market read (lib/read.ts) that is honest about its ~50% hit rate.
 */
import type { Candle } from "./market";
import { atr, ema } from "./indicators";
import { simulateTrade } from "./setups";

export type SwingTf = "30m" | "1h" | "2h" | "4h" | "6h" | "12h" | "1d";
/**
 * Per-timeframe rules, each chosen on the first 60% of every coin's history and judged on the last 40%
 * (10 coins, fees 0.05%/side). 15m and 5m never showed an edge after fees, so they have no setup of their own.
 */
export const SWING: Record<SwingTf, { N: number; H: number; stop: number; label: string }> = {
  "30m": { N: 100, H: 96, stop: 2.5, label: "30m" },
  "1h": { N: 55, H: 96, stop: 2.5, label: "1H" },
  "2h": { N: 100, H: 90, stop: 2.5, label: "2H" },
  "4h": { N: 55, H: 45, stop: 1.5, label: "4H" },
  "6h": { N: 20, H: 40, stop: 2.5, label: "6H" },
  "12h": { N: 20, H: 35, stop: 1.5, label: "12H" },
  "1d": { N: 20, H: 30, stop: 1.5, label: "1D" },
};
export const SWING_TFS = Object.keys(SWING) as SwingTf[];
export const isSwingTf = (tf: string): tf is SwingTf => tf in SWING;
export const SWING_RR: [number, number] = [0.8, 4];
/**
 * Pullback (limit) entry — research round 3 (.scratch/limit.py): instead of buying the breakout candle's close,
 * place a limit order halfway back toward the stop and wait up to M candles. On 4H this was better in BOTH halves
 * of the data (train +0.28R vs +0.18R market; unseen test 64% hit TP1, +0.19R vs +0.05R market, 9/10 coins).
 * It also fixes the "it went up one candle, then reversed" problem — you buy the dip, not the spike.
 * If the limit never fills within M candles, the setup is skipped. Not better on 1H/2H/6H/12H, so not used there.
 */
export const LIMIT_ENTRY: Partial<Record<SwingTf, { x: number; M: number }>> = { "4h": { x: 0.5, M: 6 } };
export const STOP_ATR = 1.5;
/** Unseen-period results per timeframe (last 40% of each coin's Binance history, 10 coins, fees included) */
export const SWING_STATS: Record<SwingTf, { n: number; win: number; avgR: number; coins: string; from: string }> = {
  "30m": { n: 439, win: 0.617, avgR: 0.066, coins: "6/10", from: "2025-08" },
  "1h": { n: 541, win: 0.612, avgR: 0.093, coins: "8/10", from: "2024-11" },
  "2h": { n: 365, win: 0.663, avgR: 0.235, coins: "9/10", from: "2023-02" },
  "4h": { n: 519, win: 0.642, avgR: 0.19, coins: "9/10", from: "2023-02" }, // with the pullback (limit) entry
  "6h": { n: 249, win: 0.622, avgR: 0.202, coins: "8/10", from: "2023-02" },
  "12h": { n: 135, win: 0.622, avgR: 0.188, coins: "7/10", from: "2023-02" },
  "1d": { n: 217, win: 0.59, avgR: 0.166, coins: "6/10", from: "2023-02" },
};
export const TIER_STATS: Record<string, { n: number; win: number; avgR: number; label: string }> = {
  "30m:good": { n: 439, win: 0.617, avgR: 0.066, label: "Good setup" },
  "1h:good": { n: 541, win: 0.612, avgR: 0.093, label: "Good setup" },
  "2h:strong": { n: 365, win: 0.663, avgR: 0.235, label: "Strong setup" },
  "4h:strong": { n: 519, win: 0.642, avgR: 0.19, label: "Strong setup" },
  "6h:strong": { n: 249, win: 0.622, avgR: 0.202, label: "Strong setup" },
  "12h:strong": { n: 135, win: 0.622, avgR: 0.188, label: "Strong setup" },
  "1d:strong": { n: 217, win: 0.59, avgR: 0.166, label: "Strong setup" },
  // setup #2 — breakout retest (lib/retest.ts)
  "4h:rt-good": { n: 756, win: 0.56, avgR: 0.032, label: "Good setup · retest" },
  "6h:rt-strong": { n: 308, win: 0.6, avgR: 0.155, label: "Strong setup · retest" },
  "12h:rt-good": { n: 346, win: 0.57, avgR: 0.087, label: "Good setup · retest" },
};

const DAY = 86400;
/** UTC daily candles built from any intraday series */
export function dailyFrom(c: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (const k of c) {
    const b = Math.floor(k.time / DAY) * DAY;
    const cur = out[out.length - 1];
    if (!cur || cur.time !== b) out.push({ ...k, time: b });
    else { cur.high = Math.max(cur.high, k.high); cur.low = Math.min(cur.low, k.low); cur.close = k.close; cur.volume += k.volume; }
  }
  return out;
}

export interface DailyTrend { dir: 1 | -1 | 0; close: number; e50: number; e200: number }
/** Daily trend using only daily candles that CLOSED before `t` (bar open time). Falls back to EMA50 slope if <200 days. */
export function dailyTrendSeries(day: Candle[]) {
  const cl = day.map((d) => d.close), e50 = ema(cl, 50), e200 = ema(cl, 200);
  return (t: number): DailyTrend => {
    let lo = 0, hi = day.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (day[m].time + DAY <= t) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k < 55) return { dir: 0, close: NaN, e50: NaN, e200: NaN };
    const c = cl[k], a = e50[k], b = e200[k];
    if (Number.isFinite(b)) return { dir: c > a && a > b ? 1 : c < a && a < b ? -1 : 0, close: c, e50: a, e200: b };
    const slope = a - e50[k - 5];
    return { dir: c > a && slope > 0 ? 1 : c < a && slope < 0 ? -1 : 0, close: c, e50: a, e200: b };
  };
}

export type Tier = "strong" | "good" | "weak";
export interface SwingSignal {
  tf: SwingTf; dir: 1 | -1; i: number; time: number; entry: number; stop: number; risk: number;
  level: number; volX: number; daily: DailyTrend;
  /** how far the close went past the breakout level, in ATRs */
  push: number;
  tier: Tier;
}
/**
 * Strength tiers (4H), measured INSIDE the trend-breakout signals, train 2017–21 vs unseen 2022–26:
 *   strong = close ≥ 0.7 ATR beyond the level            → 69% / 64% reached TP1 (+0.34R / +0.19R)
 *   good   = weaker push but volume ≥ 2× average          → 64% / 60%            (+0.20R / +0.10R)
 *   weak   = everything else                               → 54% / 54%            (+0.06R / −0.03R)  → not traded
 * 1D breakouts are all "strong" (61% / +0.18R unseen); tiers didn't separate further on 1D.
 */
export function tierOf(tf: SwingTf, push: number, volX: number): Tier {
  if (tf === "1d" || tf === "4h") return "strong"; // 4H: every breakout, but entered on the pullback (LIMIT_ENTRY)
  if (tf === "30m" || tf === "1h") return push >= 0.7 ? "good" : "weak";
  if (tf === "2h" || tf === "6h" || tf === "12h") return push >= 0.7 ? "strong" : "weak";
  return push >= 0.7 ? "strong" : volX >= 2 ? "good" : "weak";
}

/** Every trend-breakout signal on this series (candles must be CLOSED candles). */
export function swingSignals(c: Candle[], day: Candle[], tf: SwingTf, from = 0): SwingSignal[] {
  const { N } = SWING[tf];
  const A = atr(c);
  const trend = dailyTrendSeries(day);
  const out: SwingSignal[] = [];
  for (let i = Math.max(N + 21, from); i < c.length; i++) {
    let hh = -Infinity, ll = Infinity, hp = -Infinity, lp = Infinity;
    for (let j = i - N; j < i; j++) { hh = Math.max(hh, c[j].high); ll = Math.min(ll, c[j].low); }
    for (let j = i - 1 - N; j < i - 1; j++) { hp = Math.max(hp, c[j].high); lp = Math.min(lp, c[j].low); }
    const up = c[i].close > hh && c[i - 1].close <= hp;
    const dn = c[i].close < ll && c[i - 1].close >= lp;
    if (!up && !dn) continue;
    let vs = 0; for (let j = i - 20; j < i; j++) vs += c[j].volume;
    const volX = vs > 0 ? c[i].volume / (vs / 20) : 1;
    if (volX < 1) continue;
    const d = trend(c[i].time);
    const dir = up ? 1 : -1;
    if (d.dir !== dir || !Number.isFinite(A[i])) continue;
    const risk = SWING[tf].stop * A[i];
    const level = up ? hh : ll;
    const push = (dir * (c[i].close - level)) / A[i];
    out.push({ tf, dir, i, time: c[i].time, entry: c[i].close, stop: c[i].close - dir * risk, risk, level, volX, daily: d, push, tier: tierOf(tf, push, volX) });
  }
  return out;
}

export interface ActiveSwing extends SwingSignal { barsAgo: number; movedR: number; tp1: number; tp2: number; pending?: boolean; expiresIn?: number; filled?: boolean }
/**
 * The setup that is live right now: fired on one of the last `fresh` closed bars, not stopped out since,
 * and price has not already run more than 0.35R from the entry (never chase).
 */
export function activeSwing(c: Candle[], day: Candle[], tf: SwingTf, fresh = 3, includeWeak = false): ActiveSwing | null {
  if (c.length < SWING[tf].N + 30) return null;
  const lim = LIMIT_ENTRY[tf];
  const sigs = swingSignals(c, day, tf, c.length - (lim ? lim.M + 1 : fresh)).filter((x) => includeWeak || x.tier !== "weak");
  const s = sigs[sigs.length - 1];
  if (!s) return null;
  const last = c[c.length - 1].close;
  if (lim) {
    // pending limit order halfway back to the stop; filled → live trade from the limit price
    const L = s.entry - s.dir * lim.x * s.risk, risk = s.dir * (L - s.stop);
    let f = -1;
    for (let j = s.i + 1; j < c.length && j <= s.i + lim.M; j++) {
      if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) return null;
      if (s.dir === 1 ? c[j].low <= L : c[j].high >= L) { f = j; break; }
    }
    const tp1 = L + s.dir * SWING_RR[0] * risk, tp2 = L + s.dir * SWING_RR[1] * risk;
    if (f < 0) {
      if (c.length - 1 - s.i >= lim.M) return null; // expired unfilled
      return { ...s, entry: L, risk, barsAgo: c.length - 1 - s.i, movedR: 0, tp1, tp2, pending: true, expiresIn: lim.M - (c.length - 1 - s.i) };
    }
    for (let j = f; j < c.length; j++) {
      if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) return null;
      if (j > f && (s.dir === 1 ? c[j].high >= tp1 : c[j].low <= tp1)) return null;
    }
    const movedR = (s.dir * (last - L)) / risk;
    if (movedR > 0.35 || c.length - 1 - f > 2) return null; // filled too long ago / already ran — don't chase
    return { ...s, entry: L, risk, barsAgo: c.length - 1 - s.i, movedR, tp1, tp2, filled: true };
  }
  for (let j = s.i + 1; j < c.length; j++) {
    if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) return null;
    if (s.dir === 1 ? c[j].high >= s.entry + SWING_RR[0] * s.risk : c[j].low <= s.entry - SWING_RR[0] * s.risk) return null; // TP1 already hit — missed
  }
  const movedR = (s.dir * (last - s.entry)) / s.risk;
  if (movedR > 0.35) return null;
  return { ...s, barsAgo: c.length - 1 - s.i, movedR, tp1: s.entry + s.dir * SWING_RR[0] * s.risk, tp2: s.entry + s.dir * SWING_RR[1] * s.risk };
}

/** The level that would trigger the next setup (for WAIT verdicts) */
export function nextTrigger(c: Candle[], day: Candle[], tf: SwingTf) {
  const { N } = SWING[tf];
  const n = c.length;
  if (n < N + 2) return null;
  let hh = -Infinity, ll = Infinity;
  for (let j = n - N; j < n; j++) { hh = Math.max(hh, c[j].high); ll = Math.min(ll, c[j].low); }
  const d = dailyTrendSeries(day)(c[n - 1].time + (c[n - 1].time - c[n - 2].time));
  return { longAbove: hh, shortBelow: ll, daily: d };
}

export interface SwingRecord { n: number; wins: number; losses: number; expired: number; win: number; avgR: number; totalR: number; samples: { time: number; dir: 1 | -1; r: number; outcome: "win" | "loss" | "open" }[] }
/** Walk-forward replay of the exact live rule on this chart (fees included, one trade at a time). */
export function swingTrack(c: Candle[], day: Candle[], tf: SwingTf, bars = c.length): SwingRecord {
  const { H } = SWING[tf];
  const sigs = swingSignals(c, day, tf, Math.max(0, c.length - bars)).filter((x) => x.tier !== "weak");
  let busy = -1, wins = 0, losses = 0, expired = 0, R = 0;
  const samples: SwingRecord["samples"] = [];
  const lim = LIMIT_ENTRY[tf];
  for (const s of sigs) {
    if (s.i < busy) continue;
    let at = s.i, entry = s.entry;
    if (lim) {
      const L = s.entry - s.dir * lim.x * s.risk; let f = -1;
      for (let j = s.i + 1; j < c.length && j <= s.i + lim.M; j++) {
        if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) break;
        if (s.dir === 1 ? c[j].low <= L : c[j].high >= L) { f = j; break; }
      }
      if (f < 0) continue;
      // conservative: if the fill candle also touched the stop, count it as a loss
      if (s.dir === 1 ? c[f].low <= s.stop : c[f].high >= s.stop) { busy = f; losses++; R -= 1; samples.push({ time: s.time, dir: s.dir, r: -1, outcome: "loss" }); continue; }
      at = f; entry = L;
    }
    const res = simulateTrade(c, at, s.dir, entry, s.stop, SWING_RR, H);
    if (!res) { samples.push({ time: s.time, dir: s.dir, r: 0, outcome: "open" }); break; }
    busy = at + res.bars;
    R += res.r;
    if (res.outcome === "sl") losses++; else if (res.outcome === "time" && res.r <= 0) expired++; else wins++;
    samples.push({ time: s.time, dir: s.dir, r: res.r, outcome: res.win ? "win" : res.outcome === "sl" ? "loss" : "open" });
  }
  const n = wins + losses + expired;
  return { n, wins, losses, expired, win: n ? wins / n : 0, avgR: n ? R / n : 0, totalR: R, samples };
}
