/** Classic candlestick patterns (last N bars) for chart markers */
import type { Candle } from "./market";

export interface Pattern { i: number; time: number; name: string; dir: 1 | -1 }
export function findPatterns(c: Candle[], lookback = 160): Pattern[] {
  const out: Pattern[] = [];
  const from = Math.max(3, c.length - lookback);
  const avgBody = (i: number) => { let s = 0; for (let j = Math.max(0, i - 14); j < i; j++) s += Math.abs(c[j].close - c[j].open); return s / Math.min(14, i) || 1; };
  for (let i = from; i < c.length - 1; i++) {
    const k = c[i], p = c[i - 1], q = c[i - 2];
    const body = Math.abs(k.close - k.open), range = k.high - k.low || 1e-12;
    const upper = k.high - Math.max(k.open, k.close), lower = Math.min(k.open, k.close) - k.low;
    const ab = avgBody(i);
    const downtrend = c[i - 1].close < c[Math.max(0, i - 6)].close, uptrend = c[i - 1].close > c[Math.max(0, i - 6)].close;
    if (p.close < p.open && k.close > k.open && k.close >= p.open && k.open <= p.close && body > ab * 1.4 && downtrend) out.push({ i, time: k.time, name: "Bullish engulfing", dir: 1 });
    else if (p.close > p.open && k.close < k.open && k.close <= p.open && k.open >= p.close && body > ab * 1.4 && uptrend) out.push({ i, time: k.time, name: "Bearish engulfing", dir: -1 });
    else if (downtrend && lower >= 2 * body && upper <= body * 0.6 && body / range < 0.35) out.push({ i, time: k.time, name: "Hammer", dir: 1 });
    else if (uptrend && upper >= 2 * body && lower <= body * 0.6 && body / range < 0.35) out.push({ i, time: k.time, name: "Shooting star", dir: -1 });
    else if (q.close < q.open && Math.abs(q.close - q.open) > ab && Math.abs(p.close - p.open) < ab * 0.4 && k.close > k.open && k.close > (q.open + q.close) / 2) out.push({ i, time: k.time, name: "Morning star", dir: 1 });
    else if (q.close > q.open && Math.abs(q.close - q.open) > ab && Math.abs(p.close - p.open) < ab * 0.4 && k.close < k.open && k.close < (q.open + q.close) / 2) out.push({ i, time: k.time, name: "Evening star", dir: -1 });
  }
  return out;
}
