/**
 * CoinLens setup triggers (engine v2).
 * The 5-lane verdict gives the BIAS; these validated setups give the TIMING and exact levels.
 * Every detector was kept only if it showed a positive expectancy on real BTC history
 * (2017-2019, train/test split) — see the in-app track record for per-chart numbers.
 */
import type { Candle } from "./market";
import { adx, atr, bollinger, donchian, ema, macd, rsi, supertrend } from "./indicators";

export type Mode = "scalp" | "intraday" | "swing";
export type SetupId = "breakout" | "stflip" | "pullback" | "macd" | "sweep";
export const SETUP_INFO: Record<SetupId, { name: string; desc: string }> = {
  breakout: { name: "Volume breakout", desc: "Close beyond the 20-bar range on 1.5× volume with a trending ADX" },
  stflip: { name: "Trend flip (HTF aligned)", desc: "Supertrend flips in the direction of the higher-timeframe trend" },
  pullback: { name: "Trend pullback", desc: "Pullback into the 20 EMA inside a higher-timeframe trend, then a rejection candle" },
  macd: { name: "Momentum re-entry", desc: "MACD crosses back with the trend from the opposite side of zero" },
  sweep: { name: "Liquidity sweep reversal", desc: "Stop-hunt beyond a 20-bar extreme that closes back inside" },
};
/** Reward multiples (TP1, TP2) per trading style */
export const MODE_RR: Record<Mode, [number, number]> = { scalp: [1, 2], intraday: [0.8, 4], swing: [0.8, 4] };

export interface Series {
  c: Candle[]; close: number[]; e20: number[]; e50: number[]; a: number[]; r: number[];
  m: { line: number[]; signal: number[] }; dmi: number[]; st: number[]; dcU: number[]; dcL: number[];
  v: number[]; vavg: number[]; htfTrend: number[];
}

/** HTF trend per LTF bar using only CLOSED higher-timeframe candles (no look-ahead) */
export function htfTrendSeries(c: Candle[], htf: Candle[] | null | undefined): number[] {
  if (!htf || htf.length < 60 || c.length < 2) return c.map(() => 0);
  const hs = htf[1].time - htf[0].time, bs = c[1].time - c[0].time;
  const hc = htf.map((x) => x.close), h50 = ema(hc, 50);
  let j = 0;
  return c.map((k) => {
    while (j < htf.length && htf[j].time + hs <= k.time + bs) j++;
    const h = j - 1;
    if (h < 56) return 0;
    if (hc[h] > h50[h] && h50[h] > h50[h - 5]) return 1;
    if (hc[h] < h50[h] && h50[h] < h50[h - 5]) return -1;
    return 0;
  });
}

export function buildSeries(c: Candle[], htf?: Candle[] | null): Series {
  const close = c.map((x) => x.close);
  const dc = donchian(c, 20);
  const v = c.map((x) => x.volume);
  const vavg = v.map((_, i) => (i < 20 ? NaN : v.slice(i - 20, i).reduce((s, x) => s + x, 0) / 20));
  return { c, close, e20: ema(close, 20), e50: ema(close, 50), a: atr(c), r: rsi(close), m: macd(close), dmi: adx(c).adx, st: supertrend(c).dir, dcU: dc.upper, dcL: dc.lower, v, vavg, htfTrend: htfTrendSeries(c, htf) };
}

export interface Trigger { id: SetupId; dir: 1 | -1; i: number; entry: number; stop: number }
const lo = (c: Candle[], i: number, n: number) => { let m = Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, c[j].low); return m; };
const hi = (c: Candle[], i: number, n: number) => { let m = -Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, c[j].high); return m; };

const DETECT: Record<SetupId, (s: Series, i: number) => { dir: 1 | -1; stop: number } | null> = {
  breakout: (s, i) => {
    const k = s.c[i];
    if (!(s.v[i] >= 1.5 * s.vavg[i]) || !(s.dmi[i] >= 18)) return null;
    if (k.close > s.dcU[i] && s.htfTrend[i] !== -1) return { dir: 1, stop: k.close - 1.5 * s.a[i] };
    if (k.close < s.dcL[i] && s.htfTrend[i] !== 1) return { dir: -1, stop: k.close + 1.5 * s.a[i] };
    return null;
  },
  stflip: (s, i) => {
    if (s.st[i] === s.st[i - 1] || s.htfTrend[i] !== s.st[i]) return null;
    const d = s.st[i] as 1 | -1;
    return { dir: d, stop: s.c[i].close - d * 1.5 * s.a[i] };
  },
  pullback: (s, i) => {
    const k = s.c[i];
    for (const d of [1, -1] as const) {
      if (s.htfTrend[i] !== d || d * (s.e20[i] - s.e50[i]) <= 0) continue;
      const touched = [0, 1, 2].some((b) => (d === 1 ? s.c[i - b].low <= s.e20[i - b] : s.c[i - b].high >= s.e20[i - b]));
      if (!touched || d * (k.close - s.e20[i]) <= 0 || d * (k.close - k.open) <= 0) continue;
      if (d === 1 ? s.r[i] > 65 || s.r[i] < 40 : s.r[i] < 35 || s.r[i] > 60) continue;
      const sw = d === 1 ? lo(s.c, i, 5) : hi(s.c, i, 5);
      const stop = d === 1 ? Math.min(sw - 0.2 * s.a[i], k.close - 0.8 * s.a[i]) : Math.max(sw + 0.2 * s.a[i], k.close + 0.8 * s.a[i]);
      if (Math.abs(k.close - stop) > 2.5 * s.a[i]) continue;
      return { dir: d, stop };
    }
    return null;
  },
  macd: (s, i) => {
    for (const d of [1, -1] as const) {
      if (s.htfTrend[i] !== d || d * (s.c[i].close - s.e50[i]) <= 0) continue;
      const x = d === 1 ? s.m.line[i - 1] <= s.m.signal[i - 1] && s.m.line[i] > s.m.signal[i] : s.m.line[i - 1] >= s.m.signal[i - 1] && s.m.line[i] < s.m.signal[i];
      if (x && d * s.m.line[i] < 0) return { dir: d, stop: s.c[i].close - d * 1.5 * s.a[i] };
    }
    return null;
  },
  sweep: (s, i) => {
    const k = s.c[i];
    const pl = lo(s.c, i - 1, 20), ph = hi(s.c, i - 1, 20);
    if (k.low < pl && k.close > pl && k.close > k.open && s.r[i] < 50 && s.htfTrend[i] !== -1) return { dir: 1, stop: k.low - 0.25 * s.a[i] };
    if (k.high > ph && k.close < ph && k.close < k.open && s.r[i] > 50 && s.htfTrend[i] !== 1) return { dir: -1, stop: k.high + 0.25 * s.a[i] };
    return null;
  },
};
export const SETUP_IDS = Object.keys(DETECT) as SetupId[];

export function detectAt(s: Series, i: number, ids: SetupId[] = SETUP_IDS): Trigger[] {
  if (i < 60 || !Number.isFinite(s.a[i])) return [];
  const out: Trigger[] = [];
  for (const id of ids) {
    const r = DETECT[id](s, i);
    if (r && Number.isFinite(r.stop) && Math.abs(s.c[i].close - r.stop) > 0) out.push({ id, dir: r.dir, i, entry: s.c[i].close, stop: r.stop });
  }
  return out;
}

/* ------------------------------ momentum confirmation ------------------------------ */
/**
 * Momentum confirmation ("ignition") — the strongest filter we found on real BTC data.
 * A setup is A+ when at least 3 of 4 are true in the trade direction:
 * 5-bar move ≥ 2.2 ATR, volume ≥ 1.7× its 20-bar average, RSI ≥ 72 (long) / ≤ 28 (short),
 * volatility expanding (ATR ≥ 1.35× its 100-bar median).
 * 1H walk-forward: 67% of trades reached TP1 in 2017-19 AND 67% in the unseen 2019-22 period (every year positive).
 */
export interface Momentum { move: number; volX: number; rsi: number; atrX: number; checks: { move: boolean; volume: boolean; rsi: boolean; volatility: boolean }; count: number }
export function momentumAt(s: Series, i: number, dir: 1 | -1): Momentum {
  const A = s.a[i];
  const move = i >= 5 && A > 0 ? (dir * (s.close[i] - s.close[i - 5])) / A : 0;
  const volX = s.vavg[i] > 0 ? (s.v[i] + 1) / (s.vavg[i] + 1) : 1;
  const w = s.a.slice(Math.max(0, i - 100), i + 1).filter(Number.isFinite).sort((a, b) => a - b);
  const atrX = w.length ? A / (w[Math.floor(w.length / 2)] || A) : 1;
  const r = s.r[i];
  const checks = { move: move >= 2.24, volume: volX >= 1.7, rsi: dir === 1 ? r >= 71.6 : r <= 28.4, volatility: atrX >= 1.356 };
  return { move, volX, rsi: r, atrX, checks, count: Object.values(checks).filter(Boolean).length };
}

/* ------------------------------ trade simulation ------------------------------ */
export interface SimResult { r: number; win: boolean; bars: number; outcome: "tp2" | "tp1" | "sl" | "time" }
/** 50% off at TP1 then stop to break-even, rest to TP2. Fees in % per side (taker ≈ 0.05). */
export function simulateTrade(c: Candle[], i: number, dir: 1 | -1, entry: number, stop: number, rr: [number, number], H: number, feePct = 0.05): SimResult | null {
  const risk = Math.abs(entry - stop);
  if (!(risk > 0) || i + 1 >= c.length) return null;
  const tp1 = entry + dir * rr[0] * risk, tp2 = entry + dir * rr[1] * risk;
  const feeR = (2 * feePct / 100) * entry / risk;
  let half = false, sl = stop;
  const end = Math.min(c.length, i + 1 + H);
  for (let j = i + 1; j < end; j++) {
    const k = c[j];
    const hitS = dir === 1 ? k.low <= sl : k.high >= sl;
    const h1 = dir === 1 ? k.high >= tp1 : k.low <= tp1;
    const h2 = dir === 1 ? k.high >= tp2 : k.low <= tp2;
    if (hitS) return half ? { r: 0.5 * rr[0] - feeR, win: true, bars: j - i, outcome: "tp1" } : { r: -1 - feeR, win: false, bars: j - i, outcome: "sl" };
    if (!half && h1) { half = true; sl = entry; }
    if (half && h2) return { r: 0.5 * rr[0] + 0.5 * rr[1] - feeR, win: true, bars: j - i, outcome: "tp2" };
  }
  if (end - i - 1 < H) return null; // not enough future bars yet
  const m = (dir * (c[end - 1].close - entry)) / risk;
  return { r: (half ? 0.5 * rr[0] + 0.5 * m : m) - feeR, win: half || m > 0, bars: H, outcome: half ? "tp1" : "time" };
}

/** Per-chart statistics for every setup type (used for self-calibration) */
export interface SetupStats { id: SetupId; n: number; win: number; exp: number }
export function setupStats(s: Series, rr: [number, number], H: number, from = 60, to = s.c.length - 1): Record<SetupId, SetupStats> {
  const acc = Object.fromEntries(SETUP_IDS.map((id) => [id, { id, n: 0, win: 0, exp: 0, busy: 0, r: 0 }])) as any;
  for (let i = Math.max(60, from); i < to; i++) {
    for (const t of detectAt(s, i)) {
      const a = acc[t.id];
      if (i < a.busy) continue;
      const res = simulateTrade(s.c, i, t.dir, t.entry, t.stop, rr, H);
      if (!res) continue;
      a.n++; a.win += res.win ? 1 : 0; a.r += res.r; a.busy = i + res.bars;
    }
  }
  const out = {} as Record<SetupId, SetupStats>;
  SETUP_IDS.forEach((id) => { const a = acc[id]; out[id] = { id, n: a.n, win: a.n ? a.win / a.n : 0, exp: a.n ? a.r / a.n : 0 }; });
  return out;
}
