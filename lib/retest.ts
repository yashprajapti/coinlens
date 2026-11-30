/**
 * Setup #2 — Breakout RETEST (research round 2, .scratch/pullback.py + rtcheck.py).
 *
 * After a trend breakout, price often comes back to the level it broke. Buying that retest (or selling it in a
 * downtrend) gives a closer entry than chasing the breakout. Rule:
 *   - a candle closed beyond the prior N-bar high (low) on ≥ average volume within the last K bars
 *   - now price wicks back to that level (within 0.15 ATR) but CLOSES on the right side of it
 *   - daily trend agrees (close > EMA50 > EMA200 for longs); optional HTF filter: daily close > rising EMA50
 *   - stop = level − sa × ATR; TP1 0.8R (bank 50%, stop → entry), TP2 4R, time exit after H bars
 *
 * Also tested and REJECTED out-of-sample (lost money after fees on most coins): EMA20 pullbacks and SMC-style
 * liquidity sweeps on 15m–1D, and this retest on 15m / 30m / 1H / 2H / 1D. Kept only where it held up.
 * Out-of-sample = last 40% of each coin's history (Feb 2023 → Sep 2026), 10 coins, fees 0.05%/side.
 */
import type { Candle } from "./market";
import { atr, ema } from "./indicators";
import { dailyTrendSeries, SWING, SWING_RR, type DailyTrend, type SwingTf } from "./swing";

export type RetestTf = "4h" | "6h" | "12h";
export const RETEST: Record<RetestTf, { N: number; K: number; sa: number; htf: boolean; H: number; tier: "strong" | "good" }> = {
  "4h": { N: 20, K: 20, sa: 2.0, htf: true, H: 40, tier: "good" },
  "6h": { N: 55, K: 10, sa: 2.0, htf: true, H: 35, tier: "strong" },
  "12h": { N: 20, K: 20, sa: 2.0, htf: false, H: 30, tier: "good" },
};
export const RETEST_STATS: Record<RetestTf, { n: number; win: number; avgR: number; coins: string }> = {
  "4h": { n: 756, win: 0.56, avgR: 0.032, coins: "7/10" },
  "6h": { n: 308, win: 0.6, avgR: 0.155, coins: "7/10" },
  "12h": { n: 346, win: 0.57, avgR: 0.087, coins: "9/10" },
};
export const isRetestTf = (tf: string): tf is RetestTf => tf in RETEST;

export interface RetestSignal { tf: RetestTf; dir: 1 | -1; i: number; time: number; entry: number; stop: number; risk: number; level: number; brokeAt: number; daily: DailyTrend; tier: "strong" | "good" }

const DAY = 86400;
function htfSeries(day: Candle[]) {
  const e = ema(day.map((d) => d.close), 50);
  return (t: number): 1 | -1 | 0 => {
    let lo = 0, hi = day.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (day[m].time + DAY <= t) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k < 55) return 0;
    const s = e[k] - e[k - 5];
    return day[k].close > e[k] && s > 0 ? 1 : day[k].close < e[k] && s < 0 ? -1 : 0;
  };
}

export function retestSignals(c: Candle[], day: Candle[], tf: RetestTf, from = 0): RetestSignal[] {
  const { N, K, sa, htf, tier } = RETEST[tf];
  const A = atr(c), trend = dailyTrendSeries(day), hs = htfSeries(day);
  const n = c.length;
  const hh: number[] = new Array(n).fill(NaN), ll: number[] = new Array(n).fill(NaN), bo: number[] = new Array(n).fill(0);
  for (let i = N; i < n; i++) {
    let h = -Infinity, l = Infinity;
    for (let j = i - N; j < i; j++) { h = Math.max(h, c[j].high); l = Math.min(l, c[j].low); }
    hh[i] = h; ll[i] = l;
    if (i < 21) continue;
    let vs = 0; for (let j = i - 20; j < i; j++) vs += c[j].volume;
    const vx = vs > 0 ? c[i].volume / (vs / 20) : 1;
    if (vx >= 1) bo[i] = c[i].close > h ? 1 : c[i].close < l ? -1 : 0;
  }
  const out: RetestSignal[] = [];
  let lastU = -1, lastD = -1;
  for (let i = 0; i < n; i++) {
    if (i >= Math.max(N + 22, from) && Number.isFinite(A[i]) && bo[i] === 0) {
      const a = A[i], k = c[i];
      for (const dir of [1, -1] as const) {
        const j = dir === 1 ? lastU : lastD;
        if (j < 0 || i - j > K) continue;
        const lvl = dir === 1 ? hh[j] : ll[j];
        const touched = dir === 1 ? k.low <= lvl + 0.15 * a && k.close > lvl : k.high >= lvl - 0.15 * a && k.close < lvl;
        if (!touched) continue;
        const d = trend(k.time);
        if (d.dir !== dir) continue;
        if (htf && hs(k.time) !== dir) continue;
        const stop = lvl - dir * sa * a, risk = dir * (k.close - stop);
        if (!(risk > 0.4 * a) || risk > 4 * a) continue;
        out.push({ tf, dir, i, time: k.time, entry: k.close, stop, risk, level: lvl, brokeAt: c[j].time, daily: d, tier });
      }
    }
    if (bo[i] === 1) lastU = i;
    if (bo[i] === -1) lastD = i;
  }
  return out;
}

export interface ActiveRetest extends RetestSignal { barsAgo: number; movedR: number; tp1: number; tp2: number }
/** live retest: fired on one of the last `fresh` closed bars, not stopped / TP1 not hit since, not chased > 0.35R */
export function activeRetest(c: Candle[], day: Candle[], tf: RetestTf, fresh = 3): ActiveRetest | null {
  if (c.length < RETEST[tf].N + 40) return null;
  const sigs = retestSignals(c, day, tf, c.length - fresh);
  const s = sigs[sigs.length - 1];
  if (!s) return null;
  for (let j = s.i + 1; j < c.length; j++) {
    if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) return null;
    if (s.dir === 1 ? c[j].high >= s.entry + SWING_RR[0] * s.risk : c[j].low <= s.entry - SWING_RR[0] * s.risk) return null;
  }
  const movedR = (s.dir * (c[c.length - 1].close - s.entry)) / s.risk;
  if (movedR > 0.35) return null;
  return { ...s, barsAgo: c.length - 1 - s.i, movedR, tp1: s.entry + s.dir * SWING_RR[0] * s.risk, tp2: s.entry + s.dir * SWING_RR[1] * s.risk };
}

/** SWING tf → matching retest tf (same candles) */
export const retestFor = (tf: SwingTf): RetestTf | null => (isRetestTf(tf) ? tf : null);
export const retestHold = (tf: RetestTf) => RETEST[tf].H ?? SWING[tf].H;
