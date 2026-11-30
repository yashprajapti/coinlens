/**
 * Market read — the "which way is it leaning right now" view that every chart gets, even when there is
 * no validated setup. It is NOT a trade signal: on 5m–4H a direction lean was right only about half the
 * time in testing (READ_STATS), so it is shown with that number and a plan with a hard stop.
 */
import type { Candle } from "./market";
import { atr, ema, rsi, vwap } from "./indicators";
import { dailyTrendSeries } from "./swing";
import { fmtPrice } from "./utils";

export interface MarketRead {
  lean: 1 | -1 | 0;
  label: string; // "Leaning LONG" …
  votes: { name: string; dir: 1 | -1 | 0; note: string }[];
  agree: number; // how many votes agree with the lean (of votes.length)
  vwap: number; ema20: number; ema50: number; rsi: number;
  rangeHi: number; rangeLo: number;
  /** typical high–low range over the next `bars` candles (median of the last 300 windows) */
  move: { bars: number; range: number; pct: number };
  plan: { side: "LONG" | "SHORT" | "RANGE"; text: string; entry: number; stop: number; target: number };
  hit: number | null; edge: number | null; // tested share of leans where price was in the lean's favour `bars` candles later
}

/**
 * Measured on 10 coins, last 40% of history (.scratch/readcheck.ts): share of leans where price was on the
 * lean's side 12 candles later, and the average move in the lean's favour (in ATRs). Honest verdict: a
 * coin-flip hit rate with slightly bigger wins than losses — context, not a signal.
 */
export const READ_STATS: Record<string, { hit: number; edge: number; n: number }> = {
  "5m": { hit: 0.472, edge: 0.07, n: 50285 }, "15m": { hit: 0.472, edge: 0.074, n: 50285 }, "30m": { hit: 0.477, edge: 0.042, n: 36841 },
  "1h": { hit: 0.474, edge: 0.072, n: 34501 }, "2h": { hit: 0.48, edge: 0.093, n: 26834 }, "4h": { hit: 0.487, edge: 0.082, n: 14714 },
  "6h": { hit: 0.483, edge: 0.065, n: 10386 }, "12h": { hit: 0.487, edge: 0.051, n: 5644 }, "1d": { hit: 0.502, edge: 0.211, n: 2913 },
};

const f = (x: number) => fmtPrice(x);

export function readAt(c: Candle[], i: number, day: Candle[] | null, htf: Candle[] | null, pre?: ReturnType<typeof prep>) {
  const P = pre ?? prep(c, day, htf);
  const k = c[i];
  const votes: MarketRead["votes"] = [];
  const dd = P.trend ? P.trend(k.time).dir : 0;
  votes.push({ name: "Daily trend", dir: dd as 1 | -1 | 0, note: dd === 1 ? "up (close > EMA50 > EMA200)" : dd === -1 ? "down (close < EMA50 < EMA200)" : "mixed" });
  let hd: 1 | -1 | 0 = 0;
  if (P.hc) {
    let lo = 0, hi = P.hc.length - 1, j = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (P.hc[m].time + P.hs <= k.time + 1) { j = m; lo = m + 1; } else hi = m - 1; }
    if (j > 55) { const x = P.hc[j].close, e = P.he[j], s = P.he[j] - P.he[j - 5]; hd = x > e && s > 0 ? 1 : x < e && s < 0 ? -1 : 0; }
  }
  votes.push({ name: "Higher timeframe", dir: hd, note: hd === 1 ? "above a rising EMA50" : hd === -1 ? "below a falling EMA50" : "flat" });
  const ld = k.close > P.e20[i] && P.e20[i] > P.e50[i] ? 1 : k.close < P.e20[i] && P.e20[i] < P.e50[i] ? -1 : 0;
  votes.push({ name: "This chart", dir: ld, note: ld === 1 ? "price > EMA20 > EMA50" : ld === -1 ? "price < EMA20 < EMA50" : "EMAs tangled" });
  const vd = Number.isFinite(P.vw[i]) ? (k.close > P.vw[i] ? 1 : -1) : 0;
  votes.push({ name: "VWAP", dir: vd, note: `${vd === 1 ? "above" : "below"} ${f(P.vw[i])}` });
  const md = i >= 12 ? Math.sign(k.close - c[i - 12].close) as 1 | -1 | 0 : 0;
  votes.push({ name: "Momentum", dir: md, note: i >= 12 ? `${(((k.close - c[i - 12].close) / c[i - 12].close) * 100).toFixed(2)}% over 12 candles` : "—" });
  const sum = votes.reduce((a, v, n) => a + v.dir * (n < 3 ? 1 : 0.5), 0);
  const lean: 1 | -1 | 0 = sum >= 2 ? 1 : sum <= -2 ? -1 : 0;
  return { lean, votes, agree: lean ? votes.filter((v) => v.dir === lean).length : 0 };
}

export function prep(c: Candle[], day: Candle[] | null, htf: Candle[] | null) {
  const cl = c.map((k) => k.close);
  const hc = htf && htf.length > 60 ? htf : null;
  return {
    e20: ema(cl, 20), e50: ema(cl, 50), vw: vwap(c, 50), r: rsi(cl), a: atr(c),
    trend: day && day.length > 60 ? dailyTrendSeries(day) : null,
    hc, he: hc ? ema(hc.map((k) => k.close), 50) : [], hs: hc ? hc[1].time - hc[0].time : 0,
  };
}

export function marketRead(c: Candle[], day: Candle[] | null, htf: Candle[] | null, tf: string): MarketRead | null {
  if (c.length < 80) return null;
  const P = prep(c, day, htf), i = c.length - 1, k = c[i], A = P.a[i] || k.close * 0.005;
  const { lean, votes, agree } = readAt(c, i, day, htf, P);
  const W = c.slice(-48);
  const rangeHi = Math.max(...W.map((x) => x.high)), rangeLo = Math.min(...W.map((x) => x.low));
  const bars = 12, rs: number[] = [];
  for (let s = Math.max(0, c.length - 300 - bars); s + bars <= c.length; s++) { let h = -Infinity, l = Infinity; for (let j = s; j < s + bars; j++) { h = Math.max(h, c[j].high); l = Math.min(l, c[j].low); } rs.push(h - l); }
  rs.sort((a, b) => a - b);
  const range = rs[Math.floor(rs.length / 2)] ?? A * 3;
  let plan: MarketRead["plan"];
  if (lean !== 0) {
    const side = lean === 1 ? "LONG" : "SHORT";
    const entry = lean === 1 ? Math.min(k.close, Math.max(P.e20[i], P.vw[i] || P.e20[i])) : Math.max(k.close, Math.min(P.e20[i], P.vw[i] || P.e20[i]));
    const stop = entry - lean * 1.2 * A;
    const target = lean === 1 ? Math.max(entry + 1.5 * (entry - stop), rangeHi) : Math.min(entry - 1.5 * (stop - entry), rangeLo);
    plan = { side, entry, stop, target, text: `Only ${side === "LONG" ? "buy dips" : "sell rallies"} into ${f(entry)} (EMA20 / VWAP), stop ${f(stop)} (1.2 ATR), target ${f(target)}. No chasing, risk ≤ 0.5% — this is a lean, not a validated setup.` };
  } else {
    const mid = (rangeHi + rangeLo) / 2;
    plan = { side: "RANGE", entry: mid, stop: rangeHi + 0.5 * A, target: rangeLo, text: `No clear lean — price is ranging ${f(rangeLo)}–${f(rangeHi)}. Best edge is to stay flat; range traders fade the edges with a stop 0.5 ATR outside (${f(rangeLo - 0.5 * A)} / ${f(rangeHi + 0.5 * A)}).` };
  }
  return {
    lean, label: lean === 1 ? "Leaning LONG" : lean === -1 ? "Leaning SHORT" : "No lean (ranging)", votes, agree,
    vwap: P.vw[i], ema20: P.e20[i], ema50: P.e50[i], rsi: P.r[i], rangeHi, rangeLo,
    move: { bars, range, pct: (range / k.close) * 100 }, plan, hit: (READ_STATS[tf] ?? READ_STATS["15m"]).hit, edge: (READ_STATS[tf] ?? READ_STATS["15m"]).edge,
  };
}
