/** Technical indicators. Every function returns an array aligned with the input (NaN until warmed up). */
import type { Candle } from "./market";

const N = NaN;

export function sma(v: number[], p: number): number[] {
  const out = new Array(v.length).fill(N);
  let s = 0;
  for (let i = 0; i < v.length; i++) {
    s += v[i];
    if (i >= p) s -= v[i - p];
    if (i >= p - 1) out[i] = s / p;
  }
  return out;
}

export function ema(v: number[], p: number): number[] {
  const out = new Array(v.length).fill(N);
  const k = 2 / (p + 1);
  let prev = N;
  for (let i = 0; i < v.length; i++) {
    if (i === p - 1) prev = v.slice(0, p).reduce((a, b) => a + b, 0) / p;
    else if (i >= p) prev = v[i] * k + prev * (1 - k);
    if (i >= p - 1) out[i] = prev;
  }
  return out;
}

/** Wilder smoothing (RMA) */
function rma(v: number[], p: number): number[] {
  const out = new Array(v.length).fill(N);
  let prev = N;
  let seed = 0, cnt = 0;
  for (let i = 0; i < v.length; i++) {
    if (!Number.isFinite(v[i])) continue;
    if (cnt < p) {
      seed += v[i];
      cnt++;
      if (cnt === p) { prev = seed / p; out[i] = prev; }
    } else {
      prev = (prev * (p - 1) + v[i]) / p;
      out[i] = prev;
    }
  }
  return out;
}

export function rsi(close: number[], p = 14): number[] {
  const gains = close.map((c, i) => (i ? Math.max(0, c - close[i - 1]) : N));
  const losses = close.map((c, i) => (i ? Math.max(0, close[i - 1] - c) : N));
  const ag = rma(gains, p), al = rma(losses, p);
  return close.map((_, i) => (Number.isFinite(ag[i]) ? (al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])) : N));
}

export function macd(close: number[], f = 12, s = 26, sig = 9) {
  const ef = ema(close, f), es = ema(close, s);
  const line = close.map((_, i) => ef[i] - es[i]);
  const start = line.findIndex(Number.isFinite);
  const sigArr = new Array(close.length).fill(N);
  if (start >= 0) ema(line.slice(start), sig).forEach((x, i) => (sigArr[start + i] = x));
  return { line, signal: sigArr, hist: line.map((x, i) => x - sigArr[i]) };
}

export function bollinger(close: number[], p = 20, mult = 2) {
  const mid = sma(close, p);
  const upper = new Array(close.length).fill(N), lower = new Array(close.length).fill(N), width = new Array(close.length).fill(N);
  for (let i = p - 1; i < close.length; i++) {
    const sl = close.slice(i - p + 1, i + 1);
    const sd = Math.sqrt(sl.reduce((s, x) => s + (x - mid[i]) ** 2, 0) / p);
    upper[i] = mid[i] + mult * sd;
    lower[i] = mid[i] - mult * sd;
    width[i] = (upper[i] - lower[i]) / mid[i];
  }
  return { mid, upper, lower, width };
}

export function trueRange(c: Candle[]) {
  return c.map((x, i) => (i ? Math.max(x.high - x.low, Math.abs(x.high - c[i - 1].close), Math.abs(x.low - c[i - 1].close)) : x.high - x.low));
}
export const atr = (c: Candle[], p = 14) => rma(trueRange(c), p);

export function adx(c: Candle[], p = 14) {
  const plusDM = c.map((x, i) => {
    if (!i) return 0;
    const up = x.high - c[i - 1].high, dn = c[i - 1].low - x.low;
    return up > dn && up > 0 ? up : 0;
  });
  const minusDM = c.map((x, i) => {
    if (!i) return 0;
    const up = x.high - c[i - 1].high, dn = c[i - 1].low - x.low;
    return dn > up && dn > 0 ? dn : 0;
  });
  const tr = rma(trueRange(c), p), pdm = rma(plusDM, p), mdm = rma(minusDM, p);
  const pdi = tr.map((t, i) => (100 * pdm[i]) / t), mdi = tr.map((t, i) => (100 * mdm[i]) / t);
  const dx = pdi.map((p1, i) => (100 * Math.abs(p1 - mdi[i])) / (p1 + mdi[i] || 1));
  return { adx: rma(dx, p), pdi, mdi };
}

export function stochRsi(close: number[], p = 14, k = 3, d = 3) {
  const r = rsi(close, p);
  const raw = r.map((x, i) => {
    if (i < p * 2) return N;
    const w = r.slice(i - p + 1, i + 1);
    const lo = Math.min(...w), hi = Math.max(...w);
    return hi === lo ? 50 : ((x - lo) / (hi - lo)) * 100;
  });
  const kk = sma(raw.map((x) => (Number.isFinite(x) ? x : 0)), k).map((x, i) => (Number.isFinite(raw[i]) ? x : N));
  const dd = sma(kk.map((x) => (Number.isFinite(x) ? x : 0)), d).map((x, i) => (Number.isFinite(kk[i]) ? x : N));
  return { k: kk, d: dd };
}

export function supertrend(c: Candle[], p = 10, mult = 3) {
  const a = atr(c, p);
  const dir = new Array(c.length).fill(0);
  const line = new Array(c.length).fill(N);
  let upper = N, lower = N;
  for (let i = 0; i < c.length; i++) {
    if (!Number.isFinite(a[i])) continue;
    const hl2 = (c[i].high + c[i].low) / 2;
    const bu = hl2 + mult * a[i], bl = hl2 - mult * a[i];
    upper = !Number.isFinite(upper) || bu < upper || c[i - 1]?.close > upper ? bu : upper;
    lower = !Number.isFinite(lower) || bl > lower || c[i - 1]?.close < lower ? bl : lower;
    const prevDir = dir[i - 1] || 1;
    dir[i] = prevDir === 1 ? (c[i].close < lower ? -1 : 1) : c[i].close > upper ? 1 : -1;
    line[i] = dir[i] === 1 ? lower : upper;
  }
  return { dir, line };
}

export function ichimoku(c: Candle[]) {
  const mid = (i: number, p: number) => {
    if (i < p - 1) return N;
    const w = c.slice(i - p + 1, i + 1);
    return (Math.max(...w.map((x) => x.high)) + Math.min(...w.map((x) => x.low))) / 2;
  };
  const tenkan = c.map((_, i) => mid(i, 9));
  const kijun = c.map((_, i) => mid(i, 26));
  // spans are projected 26 bars ahead — for the current bar use the values computed 26 bars ago
  const spanA = c.map((_, i) => (i >= 26 ? (tenkan[i - 26] + kijun[i - 26]) / 2 : N));
  const spanB = c.map((_, i) => (i >= 26 ? mid(i - 26, 52) : N));
  return { tenkan, kijun, spanA, spanB };
}

export function donchian(c: Candle[], p = 20) {
  const upper = c.map((_, i) => (i >= p ? Math.max(...c.slice(i - p, i).map((x) => x.high)) : N));
  const lower = c.map((_, i) => (i >= p ? Math.min(...c.slice(i - p, i).map((x) => x.low)) : N));
  return { upper, lower };
}

export function obv(c: Candle[]) {
  let v = 0;
  return c.map((x, i) => {
    if (i) v += x.close > c[i - 1].close ? x.volume : x.close < c[i - 1].close ? -x.volume : 0;
    return v;
  });
}

export function vwap(c: Candle[], p = 50) {
  return c.map((_, i) => {
    if (i < p - 1) return N;
    let pv = 0, vv = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const tp = (c[j].high + c[j].low + c[j].close) / 3;
      pv += tp * c[j].volume;
      vv += c[j].volume;
    }
    return vv ? pv / vv : N;
  });
}

/** Swing highs / lows (fractals): a pivot is the extreme of `left` bars on each side */
export function swings(c: Candle[], left = 3) {
  const highs: { i: number; price: number }[] = [];
  const lows: { i: number; price: number }[] = [];
  for (let i = left; i < c.length - left; i++) {
    const w = c.slice(i - left, i + left + 1);
    if (c[i].high === Math.max(...w.map((x) => x.high))) highs.push({ i, price: c[i].high });
    if (c[i].low === Math.min(...w.map((x) => x.low))) lows.push({ i, price: c[i].low });
  }
  return { highs, lows };
}

/** Linear-regression slope of the last n values, as % of the mean per bar */
export function slopePct(v: number[], n = 20) {
  const s = v.slice(-n).filter(Number.isFinite);
  if (s.length < 3) return 0;
  const m = s.length, xm = (m - 1) / 2, ym = s.reduce((a, b) => a + b, 0) / m;
  let num = 0, den = 0;
  s.forEach((y, x) => { num += (x - xm) * (y - ym); den += (x - xm) ** 2; });
  return ((num / den) / (Math.abs(ym) || 1)) * 100;
}

export const last = (v: number[], k = 1) => v[v.length - k];
export const crossedAbove = (a: number[], b: number[] | number, lookback = 3) => {
  for (let k = 1; k <= lookback; k++) {
    const i = a.length - k;
    const bi = typeof b === "number" ? b : b[i], bp = typeof b === "number" ? b : b[i - 1];
    if (a[i - 1] <= bp && a[i] > bi) return true;
  }
  return false;
};
export const crossedBelow = (a: number[], b: number[] | number, lookback = 3) => {
  for (let k = 1; k <= lookback; k++) {
    const i = a.length - k;
    const bi = typeof b === "number" ? b : b[i], bp = typeof b === "number" ? b : b[i - 1];
    if (a[i - 1] >= bp && a[i] < bi) return true;
  }
  return false;
};
