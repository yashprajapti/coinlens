/**
 * Strategy Book — every setup here PASSED the CoinLens Strategy Lab (.scratch/lab.py):
 * 16 famous strategies (breakout, retest, EMA cross, MACD, RSI-2, Bollinger squeeze, Supertrend, Ichimoku,
 * inside bar, engulfing, opening-range breakout, VWAP reversion, Stoch-RSI, Keltner pullback, NR7, Heikin-Ashi)
 * × 8 timeframes (15m → 1D) × 10 coins + gold, config chosen on the first 60% of history, judged on the last 40%.
 * Kept only when the unseen part was profitable after fees (≥ +0.05R per trade, enough trades, and for crypto
 * profitable on ≥ 6 of 10 coins). Everything on 15m / 30m failed for crypto — those charts borrow 1H / 4H setups.
 *
 * Indicator maths mirrors pandas (ewm adjust=False, rolling windows) so live signals equal the tested ones.
 */
import type { Candle } from "./market";

export type Inst = "crypto" | "gold";
export type Flt = "none" | "daily" | "daily+htf";
export interface BookEntry {
  id: string; tf: string; inst: Inst; strat: string; name: string; p: Record<string, number>;
  flt: Flt; sk: number; rr: [number, number]; stats: { n: number; win: number; avgR: number; coins: string };
}
export const HOLD: Record<string, number> = { "15m": 64, "30m": 64, "1h": 64, "2h": 60, "4h": 45, "6h": 40, "12h": 35, "1d": 30 };
const NAMES: Record<string, string> = {
  stoch: "Stoch-RSI trend dip", ich: "Ichimoku TK cross", macd: "MACD trend cross", ib: "Inside-bar breakout", nr7: "NR7 range expansion",
  emax: "EMA 20/50 cross", bbsq: "Bollinger squeeze breakout", st: "Supertrend flip", brk: "Donchian breakout", rt: "Breakout retest",
  rsi2: "RSI-2 pullback", engulf: "Engulfing reversal at the extreme",
};
const E = (tf: string, inst: Inst, strat: string, p: Record<string, number>, flt: Flt, sk: number, rr: [number, number], n: number, win: number, avgR: number, coins: string): BookEntry =>
  ({ id: `${inst}:${tf}:${strat}`, tf, inst, strat, name: NAMES[strat] ?? strat, p, flt, sk, rr, stats: { n, win, avgR, coins } });

/** win = share of trades that reached TP1 (or closed green). Out-of-sample: crypto Feb 2023 → Sep 2026, gold 2018 → 2022. */
export const BOOK: BookEntry[] = [
  // crypto (Binance, 10 coins)
  E("1h", "crypto", "stoch", {}, "daily", 2.5, [1.5, 3], 1341, 0.445, 0.051, "9/10"),
  E("4h", "crypto", "ich", {}, "daily", 1.5, [0.8, 4], 534, 0.586, 0.073, "6/10"),
  E("6h", "crypto", "macd", { zero: 1 }, "none", 1.5, [1.5, 3], 597, 0.454, 0.149, "8/10"),
  E("6h", "crypto", "ich", {}, "none", 2.5, [1.5, 3], 727, 0.444, 0.061, "8/10"),
  E("6h", "crypto", "ib", {}, "daily+htf", 2.5, [1.5, 3], 650, 0.429, 0.067, "7/10"),
  E("6h", "crypto", "nr7", {}, "daily", 2.5, [1.5, 3], 1092, 0.439, 0.083, "8/10"),
  E("12h", "crypto", "emax", { fast: 20 }, "none", 2.5, [1.5, 3], 333, 0.447, 0.068, "8/10"),
  E("12h", "crypto", "macd", { zero: 0 }, "daily+htf", 2.5, [1.5, 3], 297, 0.448, 0.062, "8/10"),
  E("12h", "crypto", "bbsq", { vol: 1 }, "daily", 2.5, [1.5, 3], 105, 0.429, 0.141, "6/10"),
  E("12h", "crypto", "st", {}, "daily+htf", 2.5, [0.8, 4], 105, 0.571, 0.112, "6/10"),
  E("1d", "crypto", "st", {}, "none", 2.5, [1.5, 3], 246, 0.508, 0.168, "9/10"),
  // gold (XAUUSD 2012–2022; used for PAXG / XAUT) — one instrument, smaller samples
  E("1h", "gold", "brk", { N: 55 }, "daily+htf", 2.5, [1.5, 3], 115, 0.443, 0.051, "gold"),
  E("2h", "gold", "brk", { N: 55 }, "daily", 2.5, [1.5, 3], 81, 0.506, 0.198, "gold"),
  E("2h", "gold", "macd", { zero: 1 }, "daily", 2.5, [1.5, 3], 62, 0.5, 0.208, "gold"),
  E("2h", "gold", "emax", { fast: 20 }, "daily+htf", 2.5, [1.5, 3], 46, 0.435, 0.094, "gold"),
  E("4h", "gold", "brk", { N: 55 }, "daily+htf", 1.5, [0.8, 4], 57, 0.667, 0.193, "gold"),
  E("4h", "gold", "ib", {}, "daily", 1.5, [1.5, 3], 83, 0.446, 0.083, "gold"),
  E("6h", "gold", "macd", { zero: 0 }, "daily", 2.5, [0.8, 4], 62, 0.597, 0.106, "gold"),
  E("6h", "gold", "ib", {}, "daily+htf", 1.5, [1.5, 3], 48, 0.521, 0.126, "gold"),
  E("6h", "gold", "engulf", { lb: 5 }, "daily+htf", 2.5, [1.5, 3], 56, 0.518, 0.218, "gold"),
  E("12h", "gold", "rsi2", { lvl: 10 }, "daily+htf", 1.5, [0.8, 4], 50, 0.62, 0.099, "gold"),
  E("12h", "gold", "st", {}, "none", 2.5, [1.5, 3], 41, 0.537, 0.155, "gold"),
];
export const GOLD_SYMBOLS = new Set(["PAXG", "XAUT", "GOLD", "XAU"]);
export const instOf = (symbol: string): Inst => (GOLD_SYMBOLS.has(symbol.toUpperCase()) ? "gold" : "crypto");
export const bookFor = (tf: string, inst: Inst) => BOOK.filter((b) => b.tf === tf && b.inst === inst);

/* ------------------------------ pandas-equivalent maths ------------------------------ */
export const emaS = (x: number[], n: number) => { const a = 2 / (n + 1), o = new Array(x.length); let p = NaN; for (let i = 0; i < x.length; i++) { const v = x[i]; if (!Number.isFinite(v)) { o[i] = p; continue; } p = Number.isFinite(p) ? a * v + (1 - a) * p : v; o[i] = p; } return o as number[]; };
export const wild = (x: number[], n: number) => { const a = 1 / n, o = new Array(x.length); let p = NaN; for (let i = 0; i < x.length; i++) { const v = x[i]; if (!Number.isFinite(v)) { o[i] = p; continue; } p = Number.isFinite(p) ? a * v + (1 - a) * p : v; o[i] = p; } return o as number[]; };
export const roll = (x: number[], n: number, f: (w: number[]) => number) => x.map((_, i) => (i + 1 < n ? NaN : f(x.slice(i + 1 - n, i + 1))));
export const mean = (w: number[]) => w.reduce((a, b) => a + b, 0) / w.length;
export const std = (w: number[]) => { const m = mean(w); return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / (w.length - 1)); };
const quant = (w: number[], q: number) => { const s = w.filter(Number.isFinite).sort((a, b) => a - b); if (s.length < w.length) return NaN; const pos = (s.length - 1) * q, lo = Math.floor(pos); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo); };
export const shift = (x: number[], k = 1) => x.map((_, i) => (i - k >= 0 ? x[i - k] : NaN));

export function atrP(c: Candle[], n = 14) {
  const tr = c.map((k, i) => (i === 0 ? k.high - k.low : Math.max(k.high - k.low, Math.abs(k.high - c[i - 1].close), Math.abs(k.low - c[i - 1].close))));
  return wild(tr, n);
}
export function rsiP(cl: number[], n: number) {
  const d = cl.map((v, i) => (i ? v - cl[i - 1] : NaN));
  const u = wild(d.map((x) => (Number.isFinite(x) ? Math.max(0, x) : NaN)), n), v = wild(d.map((x) => (Number.isFinite(x) ? Math.max(0, -x) : NaN)), n);
  return u.map((x, i) => 100 - 100 / (1 + x / v[i]));
}

/** daily-trend series aligned to the chart: uses only daily candles that CLOSED before each bar opened */
export function dailyAligned(c: Candle[], day: Candle[]) {
  const dc = day.map((d) => d.close), e50 = emaS(dc, 50), e200 = emaS(dc, 200);
  const out = new Array<number>(c.length).fill(0); let k = -1;
  for (let i = 0; i < c.length; i++) {
    while (k + 1 < day.length && day[k + 1].time + 86400 <= c[i].time) k++;
    if (k < 0) continue;
    out[i] = dc[k] > e50[k] && e50[k] > e200[k] ? 1 : dc[k] < e50[k] && e50[k] < e200[k] ? -1 : 0;
  }
  return out;
}
/** higher-timeframe trend: last CLOSED HTF candle above a rising EMA50 (+1) / below a falling one (−1) */
export function htfAligned(c: Candle[], h: Candle[]) {
  const hc = h.map((x) => x.close), e = emaS(hc, 50), sec = h.length > 1 ? h[1].time - h[0].time : 86400;
  const out = new Array<number>(c.length).fill(0); let k = -1;
  for (let i = 0; i < c.length; i++) {
    while (k + 1 < h.length && h[k + 1].time + sec <= c[i].time) k++;
    if (k < 5) continue;
    const sl = e[k] - e[k - 5];
    out[i] = hc[k] > e[k] && sl > 0 ? 1 : hc[k] < e[k] && sl < 0 ? -1 : 0;
  }
  return out;
}
/** aggregate candles into a higher timeframe of `sec` seconds (UTC-aligned) */
export function resample(c: Candle[], sec: number): Candle[] {
  const out: Candle[] = [];
  for (const k of c) {
    const b = Math.floor(k.time / sec) * sec, cur = out[out.length - 1];
    if (!cur || cur.time !== b) out.push({ ...k, time: b });
    else { cur.high = Math.max(cur.high, k.high); cur.low = Math.min(cur.low, k.low); cur.close = k.close; cur.volume += k.volume; }
  }
  return out;
}
export const HTF_SEC: Record<string, number> = { "15m": 3600, "30m": 14400, "1h": 14400, "2h": 43200, "4h": 86400, "6h": 86400, "12h": 86400, "1d": 86400 };

export interface Ind { a: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[]; [k: string]: number[] }
export function indicators(cs: Candle[]): Ind {
  const o = cs.map((k) => k.open), h = cs.map((k) => k.high), l = cs.map((k) => k.low), c = cs.map((k) => k.close), v = cs.map((k) => k.volume);
  const I: Ind = { a: atrP(cs), o, h, l, c, v };
  I.e20 = emaS(c, 20); I.e50 = emaS(c, 50); I.e200 = emaS(c, 200);
  I.r14 = rsiP(c, 14); I.r2 = rsiP(c, 2);
  const e12 = emaS(c, 12), e26 = emaS(c, 26); const m = e12.map((x, i) => x - e26[i]); I.macd = m; I.msig = emaS(m, 9);
  const mid = roll(c, 20, mean), sd = roll(c, 20, std); I.bbu = mid.map((x, i) => x + 2 * sd[i]); I.bbl = mid.map((x, i) => x - 2 * sd[i]); I.bbw = mid.map((x, i) => (4 * sd[i]) / x);
  const vm = shift(roll(v, 20, mean)); I.vx = v.map((x, i) => x / vm[i]);
  // supertrend (10, 3)
  const a10 = atrP(cs, 10), st = new Array(cs.length).fill(0); let fu = (h[0] + l[0]) / 2 + 3 * a10[0], fl = (h[0] + l[0]) / 2 - 3 * a10[0];
  for (let i = 1; i < cs.length; i++) {
    const hl = (h[i] + l[i]) / 2, ub = hl + 3 * a10[i], lb = hl - 3 * a10[i];
    const pu = fu, pl = fl;
    fu = ub < pu || c[i - 1] > pu ? ub : pu;
    fl = lb > pl || c[i - 1] < pl ? lb : pl;
    st[i] = c[i] > pu ? 1 : c[i] < pl ? -1 : st[i - 1];
  }
  I.st = st;
  const hh9 = roll(h, 9, (w) => Math.max(...w)), ll9 = roll(l, 9, (w) => Math.min(...w)), hh26 = roll(h, 26, (w) => Math.max(...w)), ll26 = roll(l, 26, (w) => Math.min(...w)), hh52 = roll(h, 52, (w) => Math.max(...w)), ll52 = roll(l, 52, (w) => Math.min(...w));
  I.tk = hh9.map((x, i) => (x + ll9[i]) / 2); I.kj = hh26.map((x, i) => (x + ll26[i]) / 2);
  const sa = shift(I.tk.map((x, i) => (x + I.kj[i]) / 2), 26), sb = shift(hh52.map((x, i) => (x + ll52[i]) / 2), 26);
  I.ctop = sa.map((x, i) => (Number.isFinite(x) && Number.isFinite(sb[i]) ? Math.max(x, sb[i]) : NaN)); I.cbot = sa.map((x, i) => (Number.isFinite(x) && Number.isFinite(sb[i]) ? Math.min(x, sb[i]) : NaN));
  const rmin = roll(I.r14, 14, (w) => Math.min(...w)), rmax = roll(I.r14, 14, (w) => Math.max(...w));
  const srsi = I.r14.map((x, i) => (x - rmin[i]) / (rmax[i] - rmin[i]));
  I.sk = roll(srsi, 3, mean).map((x) => x * 100); I.sd = roll(I.sk, 3, mean);
  return I;
}

type Sig = { dir: 1 | -1; stop: number | null };
export function signalAt(I: Ind, i: number, strat: string, p: Record<string, number>, bbq?: number[], rng?: number[]): Sig | null {
  const { c, o, h, l, a } = I;
  const cross = (x: number[], y: number[]) => (x[i] > y[i] && x[i - 1] <= y[i - 1] ? 1 : x[i] < y[i] && x[i - 1] >= y[i - 1] ? -1 : 0);
  switch (strat) {
    case "brk": {
      const N = p.N; let hh = -Infinity, ll = Infinity, hp = -Infinity, lp = Infinity;
      for (let j = i - N; j < i; j++) { hh = Math.max(hh, h[j]); ll = Math.min(ll, l[j]); }
      for (let j = i - 1 - N; j < i - 1; j++) { hp = Math.max(hp, h[j]); lp = Math.min(lp, l[j]); }
      if (!(I.vx[i] >= 1)) return null;
      if (c[i] > hh && c[i - 1] <= hp) return { dir: 1, stop: null };
      if (c[i] < ll && c[i - 1] >= lp) return { dir: -1, stop: null };
      return null;
    }
    case "emax": { const k = cross(I.e20, I.e50); return k ? { dir: k as 1 | -1, stop: null } : null; }
    case "macd": {
      const x = [I.macd[i - 1] - I.msig[i - 1], I.macd[i] - I.msig[i]];
      if (x[1] > 0 && x[0] <= 0 && c[i] > I.e200[i] && (!p.zero || I.macd[i] < 0)) return { dir: 1, stop: null };
      if (x[1] < 0 && x[0] >= 0 && c[i] < I.e200[i] && (!p.zero || I.macd[i] > 0)) return { dir: -1, stop: null };
      return null;
    }
    case "rsi2": {
      if (I.r2[i] < p.lvl && c[i] > I.e200[i]) return { dir: 1, stop: null };
      if (I.r2[i] > 100 - p.lvl && c[i] < I.e200[i]) return { dir: -1, stop: null };
      return null;
    }
    case "bbsq": {
      const sq = I.bbw[i - 1] <= bbq![i];
      if (!sq || !(I.vx[i] >= p.vol)) return null;
      if (c[i] > I.bbu[i]) return { dir: 1, stop: null };
      if (c[i] < I.bbl[i]) return { dir: -1, stop: null };
      return null;
    }
    case "st": return I.st[i] === 1 && I.st[i - 1] === -1 ? { dir: 1, stop: null } : I.st[i] === -1 && I.st[i - 1] === 1 ? { dir: -1, stop: null } : null;
    case "ich": {
      const k = cross(I.tk, I.kj);
      if (k === 1 && c[i] > I.ctop[i]) return { dir: 1, stop: null };
      if (k === -1 && c[i] < I.cbot[i]) return { dir: -1, stop: null };
      return null;
    }
    case "ib": {
      if (!(h[i - 1] <= h[i - 2] && l[i - 1] >= l[i - 2])) return null;
      if (c[i] > h[i - 2]) return { dir: 1, stop: l[i - 1] - 0.1 * a[i] };
      if (c[i] < l[i - 2]) return { dir: -1, stop: h[i - 1] + 0.1 * a[i] };
      return null;
    }
    case "nr7": {
      let m = Infinity; for (let j = i - 7; j < i; j++) m = Math.min(m, rng![j]);
      if (!(rng![i - 1] <= m)) return null;
      if (c[i] > h[i - 1]) return { dir: 1, stop: l[i - 1] - 0.1 * a[i] };
      if (c[i] < l[i - 1]) return { dir: -1, stop: h[i - 1] + 0.1 * a[i] };
      return null;
    }
    case "stoch": {
      const k = cross(I.sk, I.sd);
      if (k === 1 && I.sk[i - 1] < 20 && c[i] > I.e50[i]) return { dir: 1, stop: null };
      if (k === -1 && I.sk[i - 1] > 80 && c[i] < I.e50[i]) return { dir: -1, stop: null };
      return null;
    }
    case "engulf": {
      const lb = p.lb; let mn = Infinity, mx = -Infinity; for (let j = i - lb; j < i; j++) { mn = Math.min(mn, l[j]); mx = Math.max(mx, h[j]); }
      if (c[i - 1] < o[i - 1] && c[i] > o[i] && c[i] >= o[i - 1] && o[i] <= c[i - 1] && l[i] <= mn * 1.002) return { dir: 1, stop: l[i] - 0.2 * a[i] };
      if (c[i - 1] > o[i - 1] && c[i] < o[i] && c[i] <= o[i - 1] && o[i] >= c[i - 1] && h[i] >= mx * 0.998) return { dir: -1, stop: h[i] + 0.2 * a[i] };
      return null;
    }
  }
  return null;
}

export interface BookSignal { entry: BookEntry; i: number; time: number; dir: 1 | -1; price: number; stop: number; risk: number; tp1: number; tp2: number }

/** every signal of one book entry on this series (closed candles), from bar `from` */
export function bookSignals(cs: Candle[], day: Candle[] | null, htf: Candle[] | null, b: BookEntry, from = 0): BookSignal[] {
  if (cs.length < 260) return [];
  const I = indicators(cs);
  const dd = b.flt !== "none" ? (day && day.length > 60 ? dailyAligned(cs, day) : null) : null;
  const hd = b.flt === "daily+htf" ? (htf && htf.length > 60 ? htfAligned(cs, htf) : null) : null;
  if (b.flt !== "none" && !dd) return [];
  if (b.flt === "daily+htf" && !hd) return [];
  const bbq = b.strat === "bbsq" ? shift(roll(I.bbw, 120, (w) => quant(w, 0.15))) : undefined;
  const rng = b.strat === "nr7" ? I.h.map((x, j) => x - I.l[j]) : undefined;
  const out: BookSignal[] = [];
  for (let i = Math.max(250, from); i < cs.length; i++) {
    const s = signalAt(I, i, b.strat, b.p, bbq, rng);
    if (!s) continue;
    if (dd && dd[i] !== s.dir) continue;
    if (hd && hd[i] !== s.dir) continue;
    const e = I.c[i], a = I.a[i];
    let stop = e - s.dir * b.sk * a;
    if (s.stop !== null && Number.isFinite(s.stop) && (e - s.stop) * s.dir > 0.4 * a && (e - s.stop) * s.dir < 4 * a) stop = s.stop;
    const risk = (e - stop) * s.dir;
    if (!(risk > 0)) continue;
    out.push({ entry: b, i, time: cs[i].time, dir: s.dir, price: e, stop, risk, tp1: e + s.dir * b.rr[0] * risk, tp2: e + s.dir * b.rr[1] * risk });
  }
  return out;
}

export interface LiveBook extends BookSignal { barsAgo: number; movedR: number }
/** live = fired on one of the last `fresh` closed bars, stop/TP1 not touched since, price not already > 0.35R away */
export function liveBook(cs: Candle[], day: Candle[] | null, htf: Candle[] | null, tf: string, inst: Inst, fresh = 3): LiveBook[] {
  const out: LiveBook[] = [];
  for (const b of bookFor(tf, inst)) {
    const sigs = bookSignals(cs, day, htf, b, cs.length - fresh);
    const s = sigs[sigs.length - 1];
    if (!s) continue;
    let dead = false;
    for (let j = s.i + 1; j < cs.length && !dead; j++) {
      if (s.dir === 1 ? cs[j].low <= s.stop || cs[j].high >= s.tp1 : cs[j].high >= s.stop || cs[j].low <= s.tp1) dead = true;
    }
    const movedR = (s.dir * (cs[cs.length - 1].close - s.price)) / s.risk;
    if (dead || movedR > 0.35) continue;
    out.push({ ...s, barsAgo: cs.length - 1 - s.i, movedR });
  }
  return out.sort((a, b) => b.entry.stats.avgR - a.entry.stats.avgR);
}
