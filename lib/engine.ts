/**
 * CoinLens verdict engine.
 * 24 strategies in 5 independent lanes → one reconciled verdict (LONG / SHORT / WAIT)
 * with confidence, entry zone, structural stop-loss, three targets and invalidation.
 */
import type { Candle, Flow } from "./market";
import {
  adx, atr, bollinger, crossedAbove, crossedBelow, donchian, ema, ichimoku, last, macd, obv, rsi, slopePct, stochRsi, supertrend, swings, vwap,
} from "./indicators";
import { clamp } from "./utils";
import { activeSwing, dailyFrom, isSwingTf, nextTrigger, SWING, SWING_RR, SWING_STATS, swingTrack, TIER_STATS, type SwingTf } from "./swing";
import { buildSeries, detectAt, momentumAt, MODE_RR, SETUP_INFO, setupStats, simulateTrade, type Momentum, type Mode, type SetupId, type SetupStats, type Trigger } from "./setups";
import { marketRead, type MarketRead } from "./read";
import { isRetestTf } from "./retest";
import { liveSetups, type LiveSetup } from "./allSetups";
import { bookFor, type Inst } from "./strategies";

export type Lane = "technical" | "structure" | "flow" | "news" | "macro";
export type Action = "LONG" | "SHORT" | "WAIT";

export interface StrategyResult {
  id: string;
  name: string;
  lane: Lane;
  signal: -1 | 0 | 1;
  strength: number; // 0..1
  detail: string;
}
export interface LaneScore { lane: Lane; score: number; label: string; bullish: number; bearish: number; neutral: number }
export interface Levels {
  entry: number;
  /** pullback entry: place a limit order at `entry`, valid for `expiresIn` candles */
  limit?: { expiresIn: number } | null;
  entryZone: [number, number];
  stop: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskPct: number;
  rr: [number, number, number];
}
export interface Verdict {
  action: Action;
  score: number; // -1..1
  confidence: number; // 0..100
  price: number;
  atr: number;
  atrPct: number;
  regime: string;
  lanes: LaneScore[];
  strategies: StrategyResult[];
  levels: Levels | null;
  triggers: { longAbove: number; shortBelow: number };
  support: number[];
  resistance: number[];
  reasons: string[];
  invalidation: string;
  indicators: { rsi: number; macdHist: number; adx: number; ema20: number; ema50: number; ema200: number; vwap: number };
  /** engine v2 */
  mode: Mode;
  htfTrend: -1 | 0 | 1;
  setup: { id: SetupId | "confluence" | "trend"; name: string; desc: string; barsAgo: number; stats: { n: number; win: number; exp: number } | null; tested?: { n: number; win: number; avgR: number; coins: string; tf: string } } | null;
  calibration: Record<SetupId, SetupStats> | null;
  quality: number; // 0..100 setup quality score
  /** A+ = momentum-confirmed setup (3/4 checks), A = valid setup without momentum confirmation */
  grade?: "A+" | "A" | null;
  momentum?: Momentum | null;
  /** WAIT verdicts: the trend-breakout trigger being watched and how far away it is (in ATRs of the setup chart) */
  watch?: { dir: 1 | -1 | 0; level: number; distAtr: number; tf: string } | null;
  /** setup strength label (only for live trades) + its tested hit rate */
  strength?: { tier: "strong" | "good"; label: string; hit: number; avgR: number; n: number } | null;
  /** market read (lean + levels + plan) — always present, honest about its ~50% hit rate */
  read?: MarketRead | null;
}

export interface EngineContext {
  flow?: Flow | null;
  news?: { score: number; count: number; headline?: string } | null;
  macro?: { fng?: number; btcTrend?: number; breadth?: number; marketChange?: number; isBTC?: boolean } | null;
  htf?: Candle[] | null; // higher-timeframe candles for multi-timeframe alignment
  mode?: Mode;
  /** max bars a trade is held when replaying history */
  horizon?: number;
  /** chart timeframe + swing context (daily candles, 4H candles for lower timeframes) */
  tf?: string;
  day?: Candle[] | null;
  h4?: Candle[] | null;
  h1?: Candle[] | null;
  /** crypto (default) or gold — picks the strategy book that was tested on that market */
  inst?: Inst;
}

export const LANES: { id: Lane; label: string; weight: number; blurb: string }[] = [
  { id: "technical", label: "Technical", weight: 0.35, blurb: "Trend, momentum & volatility indicators" },
  { id: "structure", label: "Structure", weight: 0.25, blurb: "Smart-money concepts: BOS/CHoCH, order blocks, FVGs, S/R, liquidity" },
  { id: "flow", label: "Flow", weight: 0.15, blurb: "Volume, OBV, funding rate & open interest" },
  { id: "news", label: "News", weight: 0.1, blurb: "Sentiment of fresh headlines about the coin & market" },
  { id: "macro", label: "Macro", weight: 0.15, blurb: "Fear & Greed, Bitcoin trend, market breadth" },
];

export const STRATEGY_CATALOG: { id: string; name: string; lane: Lane; desc: string }[] = [
  { id: "ema_stack", name: "EMA 20/50/200 stack", lane: "technical", desc: "Trend direction from price vs three moving averages" },
  { id: "cross", name: "Golden / Death cross", lane: "technical", desc: "EMA 50 vs EMA 200 regime and fresh crosses" },
  { id: "rsi", name: "RSI (14)", lane: "technical", desc: "Momentum, overbought / oversold" },
  { id: "rsi_div", name: "RSI divergence", lane: "technical", desc: "Price vs momentum disagreement at swing points" },
  { id: "macd", name: "MACD (12,26,9)", lane: "technical", desc: "Momentum crossovers and histogram slope" },
  { id: "bb", name: "Bollinger Bands", lane: "technical", desc: "Squeezes, breakouts and mean reversion" },
  { id: "supertrend", name: "Supertrend (10,3)", lane: "technical", desc: "ATR trailing trend filter" },
  { id: "ichimoku", name: "Ichimoku Cloud", lane: "technical", desc: "Cloud position and Tenkan/Kijun cross" },
  { id: "adx", name: "ADX / DMI", lane: "technical", desc: "Trend strength and direction" },
  { id: "stochrsi", name: "Stochastic RSI", lane: "technical", desc: "Short-term momentum turns" },
  { id: "donchian", name: "Donchian breakout (20)", lane: "technical", desc: "Turtle-style range breakouts" },
  { id: "mtf", name: "Higher-timeframe alignment", lane: "technical", desc: "Trade with the bigger trend" },
  { id: "structure", name: "Market structure (BOS / CHoCH)", lane: "structure", desc: "Higher highs & lows, breaks and changes of character" },
  { id: "orderblock", name: "Order blocks", lane: "structure", desc: "Institutional supply & demand zones" },
  { id: "fvg", name: "Fair value gaps", lane: "structure", desc: "Price imbalances that tend to get filled" },
  { id: "sr", name: "Support & resistance", lane: "structure", desc: "Clustered swing levels" },
  { id: "sweep", name: "Liquidity sweep", lane: "structure", desc: "Stop hunts beyond swing points that reverse" },
  { id: "volume", name: "Volume surge", lane: "flow", desc: "Participation behind the move" },
  { id: "obv", name: "OBV trend / divergence", lane: "flow", desc: "Is volume confirming price?" },
  { id: "vwap", name: "VWAP position", lane: "flow", desc: "Price vs volume-weighted average" },
  { id: "funding", name: "Funding rate", lane: "flow", desc: "Crowded longs / shorts in perpetual futures" },
  { id: "oi", name: "Open interest", lane: "flow", desc: "New money entering or leaving" },
  { id: "news", name: "News sentiment", lane: "news", desc: "Scored headlines about the coin and market" },
  { id: "fng", name: "Fear & Greed", lane: "macro", desc: "Contrarian sentiment at extremes" },
  { id: "btc", name: "Bitcoin trend", lane: "macro", desc: "Alts rarely rally against BTC" },
  { id: "breadth", name: "Market breadth", lane: "macro", desc: "How many coins are rising" },
];

const R = (id: string, lane: Lane, signal: -1 | 0 | 1, strength: number, detail: string): StrategyResult => ({
  id, lane, signal, strength: clamp(strength, 0, 1), detail, name: STRATEGY_CATALOG.find((s) => s.id === id)?.name ?? id,
});
const pctStr = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`;

/* ----------------------------------------------------------------------------- */
/* Structure helpers                                                               */
/* ----------------------------------------------------------------------------- */
function clusterLevels(points: number[], tol: number) {
  const s = [...points].sort((a, b) => a - b);
  const groups: number[][] = [];
  s.forEach((p) => {
    const g = groups[groups.length - 1];
    if (g && Math.abs(p - g[g.length - 1]) <= tol) g.push(p);
    else groups.push([p]);
  });
  return groups.map((g) => ({ price: g.reduce((a, b) => a + b, 0) / g.length, touches: g.length })).sort((a, b) => b.touches - a.touches);
}

function orderBlocks(c: Candle[], a: number[]) {
  const bull: { top: number; bottom: number; i: number }[] = [];
  const bear: { top: number; bottom: number; i: number }[] = [];
  for (let i = c.length - 120; i < c.length - 3; i++) {
    if (i < 1 || !Number.isFinite(a[i])) continue;
    const move = c[i + 3].close - c[i].close;
    if (c[i].close < c[i].open && move > 2 * a[i]) bull.push({ top: c[i].high, bottom: c[i].low, i });
    if (c[i].close > c[i].open && -move > 2 * a[i]) bear.push({ top: c[i].high, bottom: c[i].low, i });
  }
  // unmitigated = price hasn't closed through the zone since it formed
  const px = c[c.length - 1].close;
  const liveBull = bull.filter((z) => !c.slice(z.i + 4).some((x) => x.close < z.bottom) && z.top <= px * 1.002);
  const liveBear = bear.filter((z) => !c.slice(z.i + 4).some((x) => x.close > z.top) && z.bottom >= px * 0.998);
  return { bull: liveBull.sort((x, y) => y.top - x.top), bear: liveBear.sort((x, y) => x.bottom - y.bottom) };
}

function fairValueGaps(c: Candle[]) {
  const px = c[c.length - 1].close;
  const bull: { top: number; bottom: number; i: number }[] = [];
  const bear: { top: number; bottom: number; i: number }[] = [];
  for (let i = Math.max(2, c.length - 100); i < c.length; i++) {
    if (c[i].low > c[i - 2].high) bull.push({ top: c[i].low, bottom: c[i - 2].high, i });
    if (c[i].high < c[i - 2].low) bear.push({ top: c[i - 2].low, bottom: c[i].high, i });
  }
  const openBull = bull.filter((g) => !c.slice(g.i + 1).some((x) => x.low <= g.bottom) && g.top < px);
  const openBear = bear.filter((g) => !c.slice(g.i + 1).some((x) => x.high >= g.top) && g.bottom > px);
  return { bull: openBull.sort((a, b) => b.top - a.top), bear: openBear.sort((a, b) => a.bottom - b.bottom) };
}

/* ----------------------------------------------------------------------------- */
/* Main analysis                                                                   */
/* ----------------------------------------------------------------------------- */
export function analyzeCore(all: Candle[], ctx: EngineContext = {}): Verdict | null {
  const c = all.slice(-320);
  if (c.length < 60) return null;
  const close = c.map((x) => x.close);
  const px = last(close);
  const e20 = ema(close, 20), e50 = ema(close, 50), e200 = ema(close, Math.min(200, c.length - 5));
  const r = rsi(close);
  const m = macd(close);
  const bb = bollinger(close);
  const a = atr(c);
  const A = last(a);
  const st = supertrend(c);
  const ich = ichimoku(c);
  const dmi = adx(c);
  const srsi = stochRsi(close);
  const dc = donchian(c);
  const ob = obv(c);
  const vw = vwap(c);
  const sw = swings(c, 3);
  const res: StrategyResult[] = [];

  /* ---------------- Technical ---------------- */
  {
    const above = [e20, e50, e200].map((x) => px > last(x));
    const n = above.filter(Boolean).length;
    const stacked = last(e20) > last(e50) && last(e50) > last(e200);
    const stackedDn = last(e20) < last(e50) && last(e50) < last(e200);
    if (n === 3 && stacked) res.push(R("ema_stack", "technical", 1, 0.9, "Price above EMA 20 > 50 > 200 — clean uptrend"));
    else if (n === 0 && stackedDn) res.push(R("ema_stack", "technical", -1, 0.9, "Price below EMA 20 < 50 < 200 — clean downtrend"));
    else if (n >= 2) res.push(R("ema_stack", "technical", 1, 0.45, `Price above ${n} of 3 EMAs`));
    else if (n <= 1) res.push(R("ema_stack", "technical", -1, 0.45, `Price below ${3 - n} of 3 EMAs`));
  }
  {
    const golden = crossedAbove(e50, e200, 12), death = crossedBelow(e50, e200, 12);
    if (golden) res.push(R("cross", "technical", 1, 0.9, "Fresh golden cross (EMA 50 crossed above 200)"));
    else if (death) res.push(R("cross", "technical", -1, 0.9, "Fresh death cross (EMA 50 crossed below 200)"));
    else res.push(R("cross", "technical", last(e50) > last(e200) ? 1 : -1, 0.4, `EMA 50 ${last(e50) > last(e200) ? "above" : "below"} EMA 200 (${last(e50) > last(e200) ? "bull" : "bear"} regime)`));
  }
  {
    const v = last(r), prev = last(r, 4);
    if (v < 30) res.push(R("rsi", "technical", 1, v < 22 ? 0.9 : 0.65, `RSI ${v.toFixed(0)} — oversold, bounce likely`));
    else if (v > 70) res.push(R("rsi", "technical", -1, v > 78 ? 0.9 : 0.65, `RSI ${v.toFixed(0)} — overbought, pullback risk`));
    else if (v > 55 && v > prev) res.push(R("rsi", "technical", 1, 0.45, `RSI ${v.toFixed(0)} rising — bullish momentum`));
    else if (v < 45 && v < prev) res.push(R("rsi", "technical", -1, 0.45, `RSI ${v.toFixed(0)} falling — bearish momentum`));
    else res.push(R("rsi", "technical", 0, 0, `RSI ${v.toFixed(0)} — neutral`));
  }
  {
    const lows = sw.lows.slice(-2), highs = sw.highs.slice(-2);
    let done = false;
    if (lows.length === 2 && lows[1].i > c.length - 30) {
      const [l1, l2] = lows;
      if (l2.price < l1.price && r[l2.i] > r[l1.i] + 2) { res.push(R("rsi_div", "technical", 1, 0.75, "Bullish divergence: lower low in price, higher low in RSI")); done = true; }
    }
    if (!done && highs.length === 2 && highs[1].i > c.length - 30) {
      const [h1, h2] = highs;
      if (h2.price > h1.price && r[h2.i] < r[h1.i] - 2) { res.push(R("rsi_div", "technical", -1, 0.75, "Bearish divergence: higher high in price, lower high in RSI")); done = true; }
    }
    if (!done) res.push(R("rsi_div", "technical", 0, 0, "No RSI divergence at recent swings"));
  }
  {
    const up = crossedAbove(m.line, m.signal, 3), dn = crossedBelow(m.line, m.signal, 3);
    const h = last(m.hist), hp = last(m.hist, 2);
    if (up) res.push(R("macd", "technical", 1, last(m.line) < 0 ? 0.8 : 0.65, `MACD bullish cross${last(m.line) < 0 ? " below zero (early reversal)" : ""}`));
    else if (dn) res.push(R("macd", "technical", -1, last(m.line) > 0 ? 0.8 : 0.65, `MACD bearish cross${last(m.line) > 0 ? " above zero (early reversal)" : ""}`));
    else res.push(R("macd", "technical", h > 0 ? 1 : -1, h > hp === h > 0 ? 0.45 : 0.2, `MACD histogram ${h > 0 ? "positive" : "negative"} and ${Math.abs(h) > Math.abs(hp) ? "expanding" : "fading"}`));
  }
  {
    const w = bb.width.slice(-120).filter(Number.isFinite);
    const wNow = last(bb.width);
    const squeeze = wNow <= [...w].sort((x, y) => x - y)[Math.floor(w.length * 0.12)];
    const expanding = wNow > last(bb.width, 4);
    if (px > last(bb.upper) && expanding) res.push(R("bb", "technical", 1, 0.6, "Close above upper band with expanding bands — breakout"));
    else if (px < last(bb.lower) && expanding) res.push(R("bb", "technical", -1, 0.6, "Close below lower band with expanding bands — breakdown"));
    else if (px <= last(bb.lower) * 1.003) res.push(R("bb", "technical", 1, 0.45, "Tagging the lower band — mean-reversion bounce zone"));
    else if (px >= last(bb.upper) * 0.997) res.push(R("bb", "technical", -1, 0.45, "Tagging the upper band — stretched"));
    else res.push(R("bb", "technical", 0, 0, squeeze ? "Bollinger squeeze — volatility breakout pending" : "Inside the bands"));
  }
  {
    const d = last(st.dir), flip = st.dir.slice(-4).some((x, i, arr) => i && x !== arr[i - 1]);
    res.push(R("supertrend", "technical", d === 1 ? 1 : -1, flip ? 0.85 : 0.55, `Supertrend ${d === 1 ? "bullish" : "bearish"}${flip ? " (just flipped)" : ""} · line ${last(st.line).toPrecision(6)}`));
  }
  {
    const top = Math.max(last(ich.spanA), last(ich.spanB)), bot = Math.min(last(ich.spanA), last(ich.spanB));
    const tk = last(ich.tenkan) > last(ich.kijun);
    if (px > top) res.push(R("ichimoku", "technical", 1, tk ? 0.8 : 0.5, `Price above the cloud${tk ? ", Tenkan > Kijun" : ""}`));
    else if (px < bot) res.push(R("ichimoku", "technical", -1, !tk ? 0.8 : 0.5, `Price below the cloud${!tk ? ", Tenkan < Kijun" : ""}`));
    else res.push(R("ichimoku", "technical", 0, 0, "Price inside the cloud — no edge"));
  }
  {
    const v = last(dmi.adx), up = last(dmi.pdi) > last(dmi.mdi);
    if (v >= 25) res.push(R("adx", "technical", up ? 1 : -1, clamp((v - 20) / 25, 0.4, 1), `ADX ${v.toFixed(0)} — strong ${up ? "up" : "down"}trend (+DI ${up ? ">" : "<"} −DI)`));
    else res.push(R("adx", "technical", 0, 0, `ADX ${v.toFixed(0)} — weak / ranging market`));
  }
  {
    const k = last(srsi.k), d = last(srsi.d);
    if (crossedAbove(srsi.k, srsi.d, 2) && k < 30) res.push(R("stochrsi", "technical", 1, 0.6, `Stoch RSI bullish cross from oversold (${k.toFixed(0)})`));
    else if (crossedBelow(srsi.k, srsi.d, 2) && k > 70) res.push(R("stochrsi", "technical", -1, 0.6, `Stoch RSI bearish cross from overbought (${k.toFixed(0)})`));
    else res.push(R("stochrsi", "technical", k > d ? 1 : k < d ? -1 : 0, 0.2, `Stoch RSI ${k.toFixed(0)} / ${d.toFixed(0)}`));
  }
  {
    if (px > last(dc.upper)) res.push(R("donchian", "technical", 1, 0.7, "Breakout above the 20-bar high"));
    else if (px < last(dc.lower)) res.push(R("donchian", "technical", -1, 0.7, "Breakdown below the 20-bar low"));
    else {
      const pos = (px - last(dc.lower)) / (last(dc.upper) - last(dc.lower) || 1);
      res.push(R("donchian", "technical", 0, 0, `Inside 20-bar range (${(pos * 100).toFixed(0)}% of range)`));
    }
  }
  if (ctx.htf && ctx.htf.length > 60) {
    const hc = ctx.htf.map((x) => x.close);
    const h50 = ema(hc, 50);
    const up = last(hc) > last(h50) && slopePct(h50, 10) > 0;
    const dn = last(hc) < last(h50) && slopePct(h50, 10) < 0;
    res.push(R("mtf", "technical", up ? 1 : dn ? -1 : 0, up || dn ? 0.7 : 0, up ? "Higher timeframe trending up (above rising EMA 50)" : dn ? "Higher timeframe trending down (below falling EMA 50)" : "Higher timeframe mixed"));
  }

  /* ---------------- Structure (SMC) ---------------- */
  const H = sw.highs, L = sw.lows;
  {
    const [h1, h2] = H.slice(-2), [l1, l2] = L.slice(-2);
    const hh = h1 && h2 && h2.price > h1.price, hl = l1 && l2 && l2.price > l1.price;
    const lh = h1 && h2 && h2.price < h1.price, ll = l1 && l2 && l2.price < l1.price;
    const lastH = H[H.length - 1], lastL = L[L.length - 1];
    if (lh && ll && lastH && px > lastH.price) res.push(R("structure", "structure", 1, 0.85, "Bullish CHoCH — downtrend structure broken to the upside"));
    else if (hh && hl && lastL && px < lastL.price) res.push(R("structure", "structure", -1, 0.85, "Bearish CHoCH — uptrend structure broken to the downside"));
    else if (hh && hl) res.push(R("structure", "structure", 1, lastH && px > lastH.price ? 0.8 : 0.6, `Higher highs & higher lows${lastH && px > lastH.price ? " + bullish BOS" : ""}`));
    else if (lh && ll) res.push(R("structure", "structure", -1, lastL && px < lastL.price ? 0.8 : 0.6, `Lower highs & lower lows${lastL && px < lastL.price ? " + bearish BOS" : ""}`));
    else res.push(R("structure", "structure", 0, 0, "Mixed structure — range"));
  }
  const obs = orderBlocks(c, a);
  {
    const nb = obs.bull[0], ns = obs.bear[0];
    const dB = nb ? (px - nb.top) / A : Infinity, dS = ns ? (ns.bottom - px) / A : Infinity;
    if (nb && dB <= 0.6) res.push(R("orderblock", "structure", 1, 0.75, `Price at a bullish order block (${nb.bottom.toPrecision(6)}–${nb.top.toPrecision(6)})`));
    else if (ns && dS <= 0.6) res.push(R("orderblock", "structure", -1, 0.75, `Price at a bearish order block (${ns.bottom.toPrecision(6)}–${ns.top.toPrecision(6)})`));
    else res.push(R("orderblock", "structure", 0, 0, `Nearest demand ${nb ? nb.top.toPrecision(6) : "—"} · supply ${ns ? ns.bottom.toPrecision(6) : "—"}`));
  }
  const fvg = fairValueGaps(c);
  {
    const gb = fvg.bull[0], gs = fvg.bear[0];
    const dB = gb ? (px - gb.top) / A : Infinity, dS = gs ? (gs.bottom - px) / A : Infinity;
    if (gb && dB < 0.8 && dB <= dS) res.push(R("fvg", "structure", 1, 0.55, `Sitting on an unfilled bullish FVG (${gb.bottom.toPrecision(6)}–${gb.top.toPrecision(6)})`));
    else if (gs && dS < 0.8) res.push(R("fvg", "structure", -1, 0.55, `Under an unfilled bearish FVG (${gs.bottom.toPrecision(6)}–${gs.top.toPrecision(6)})`));
    else if (gs && dS < 3) res.push(R("fvg", "structure", 1, 0.25, `Unfilled FVG above at ${gs.bottom.toPrecision(6)} — acts as a magnet`));
    else if (gb && dB < 3) res.push(R("fvg", "structure", -1, 0.25, `Unfilled FVG below at ${gb.top.toPrecision(6)} — may get filled`));
    else res.push(R("fvg", "structure", 0, 0, "No nearby fair value gaps"));
  }
  const levels = clusterLevels([...H.slice(-12).map((h) => h.price), ...L.slice(-12).map((l) => l.price)], A * 0.6);
  const support = levels.filter((l) => l.price < px).sort((x, y) => y.price - x.price).map((l) => l.price).slice(0, 3);
  const resistance = levels.filter((l) => l.price > px).sort((x, y) => x.price - y.price).map((l) => l.price).slice(0, 3);
  {
    const s = support[0], rr = resistance[0];
    const brokeRes = levels.some((l) => l.price < px && l.price > c[c.length - 4].close && l.touches >= 2);
    if (brokeRes) res.push(R("sr", "structure", 1, 0.7, "Just broke above a tested resistance"));
    else if (s !== undefined && (px - s) / A < 0.6) res.push(R("sr", "structure", 1, 0.55, `Holding support at ${s.toPrecision(6)}`));
    else if (rr !== undefined && (rr - px) / A < 0.6) res.push(R("sr", "structure", -1, 0.55, `Testing resistance at ${rr.toPrecision(6)}`));
    else res.push(R("sr", "structure", 0, 0, `Between support ${s?.toPrecision(6) ?? "—"} and resistance ${rr?.toPrecision(6) ?? "—"}`));
  }
  {
    const lc = c[c.length - 1], pc = c[c.length - 2];
    const lowRef = L.filter((l) => l.i < c.length - 3).slice(-1)[0];
    const highRef = H.filter((h) => h.i < c.length - 3).slice(-1)[0];
    const bullSweep = lowRef && [lc, pc].some((x) => x.low < lowRef.price && x.close > lowRef.price);
    const bearSweep = highRef && [lc, pc].some((x) => x.high > highRef.price && x.close < highRef.price);
    if (bullSweep) res.push(R("sweep", "structure", 1, 0.7, `Sell-side liquidity swept below ${lowRef.price.toPrecision(6)} and reclaimed`));
    else if (bearSweep) res.push(R("sweep", "structure", -1, 0.7, `Buy-side liquidity swept above ${highRef.price.toPrecision(6)} and rejected`));
    else res.push(R("sweep", "structure", 0, 0, "No recent liquidity sweep"));
  }

  /* ---------------- Flow ---------------- */
  {
    const v = c.map((x) => x.volume);
    const avg = v.slice(-23, -3).reduce((s, x) => s + x, 0) / 20;
    const recent = v.slice(-3).reduce((s, x) => s + x, 0) / 3;
    const ratio = recent / (avg || 1);
    const dir = px - c[c.length - 4].close;
    if (ratio > 1.5) res.push(R("volume", "flow", dir > 0 ? 1 : -1, clamp((ratio - 1) / 2, 0.4, 0.9), `Volume ${ratio.toFixed(1)}× average on a ${dir > 0 ? "rising" : "falling"} move`));
    else res.push(R("volume", "flow", 0, 0, `Volume ${ratio.toFixed(1)}× average — no surge`));
  }
  {
    const so = slopePct(ob.map((x) => x + 1e12), 20), sp = slopePct(close, 20);
    const obvUp = ob[ob.length - 1] > ob[ob.length - 20], pUp = sp > 0;
    if (obvUp && !pUp) res.push(R("obv", "flow", 1, 0.6, "Bullish OBV divergence — accumulation while price dips"));
    else if (!obvUp && pUp) res.push(R("obv", "flow", -1, 0.6, "Bearish OBV divergence — distribution into strength"));
    else res.push(R("obv", "flow", obvUp ? 1 : -1, 0.35, `OBV ${obvUp ? "rising" : "falling"} with price — volume confirms`));
    void so;
  }
  {
    const v = last(vw);
    res.push(R("vwap", "flow", px > v ? 1 : -1, Math.abs(px - v) / A > 1 ? 0.5 : 0.3, `Price ${px > v ? "above" : "below"} 50-bar VWAP (${v.toPrecision(6)})`));
  }
  if (ctx.flow) {
    const f = ctx.flow.fundingRate;
    if (f !== null) {
      const bp = f * 100;
      if (bp > 0.05) res.push(R("funding", "flow", -1, 0.6, `Funding ${bp.toFixed(3)}% — longs crowded, squeeze risk`));
      else if (bp < -0.01) res.push(R("funding", "flow", 1, 0.6, `Funding ${bp.toFixed(3)}% — shorts crowded, short-squeeze fuel`));
      else res.push(R("funding", "flow", 0, 0, `Funding ${bp.toFixed(3)}% — balanced`));
    }
    const oi = ctx.flow.oiChangePct;
    if (oi !== null) {
      const pc = ((px - c[Math.max(0, c.length - 25)].close) / c[Math.max(0, c.length - 25)].close) * 100;
      if (oi > 3 && pc > 0) res.push(R("oi", "flow", 1, 0.6, `OI ${pctStr(oi)} with price up — new longs entering`));
      else if (oi > 3 && pc < 0) res.push(R("oi", "flow", -1, 0.6, `OI ${pctStr(oi)} with price down — new shorts entering`));
      else if (oi < -3 && pc > 0) res.push(R("oi", "flow", 1, 0.3, `OI ${pctStr(oi)} with price up — short covering`));
      else if (oi < -3 && pc < 0) res.push(R("oi", "flow", -1, 0.3, `OI ${pctStr(oi)} with price down — long liquidation`));
      else res.push(R("oi", "flow", 0, 0, `OI ${pctStr(oi)} — little change`));
    }
  }

  /* ---------------- News ---------------- */
  if (ctx.news) {
    const { score, count, headline } = ctx.news;
    if (!count) res.push(R("news", "news", 0, 0, "No fresh headlines in the last 48h"));
    else res.push(R("news", "news", score > 0.12 ? 1 : score < -0.12 ? -1 : 0, clamp(Math.abs(score) * 1.5, 0, 1), `${count} headline${count === 1 ? "" : "s"}, sentiment ${score >= 0 ? "+" : ""}${score.toFixed(2)}${headline ? ` — “${headline.slice(0, 80)}${headline.length > 80 ? "…" : ""}”` : ""}`));
  } else res.push(R("news", "news", 0, 0, "News feed not loaded"));

  /* ---------------- Macro ---------------- */
  if (ctx.macro) {
    const { fng, btcTrend, breadth, isBTC, marketChange } = ctx.macro;
    if (fng !== undefined) {
      if (fng <= 20) res.push(R("fng", "macro", 1, 0.6, `Fear & Greed ${fng} (Extreme Fear) — contrarian buy zone`));
      else if (fng >= 80) res.push(R("fng", "macro", -1, 0.6, `Fear & Greed ${fng} (Extreme Greed) — euphoria, take profits`));
      else if (fng >= 56) res.push(R("fng", "macro", 1, 0.25, `Fear & Greed ${fng} (Greed) — risk-on`));
      else if (fng <= 44) res.push(R("fng", "macro", -1, 0.25, `Fear & Greed ${fng} (Fear) — risk-off`));
      else res.push(R("fng", "macro", 0, 0, `Fear & Greed ${fng} (Neutral)`));
    }
    if (!isBTC && btcTrend !== undefined) res.push(R("btc", "macro", btcTrend > 0.15 ? 1 : btcTrend < -0.15 ? -1 : 0, Math.abs(btcTrend), btcTrend > 0.15 ? "Bitcoin trending up — tailwind for alts" : btcTrend < -0.15 ? "Bitcoin trending down — headwind for alts" : "Bitcoin sideways"));
    if (isBTC && marketChange !== undefined) res.push(R("btc", "macro", marketChange > 1 ? 1 : marketChange < -1 ? -1 : 0, clamp(Math.abs(marketChange) / 5, 0, 0.6), `Total crypto market cap ${pctStr(marketChange)} in 24h`));
    if (breadth !== undefined) res.push(R("breadth", "macro", breadth > 0.62 ? 1 : breadth < 0.38 ? -1 : 0, Math.abs(breadth - 0.5) * 1.6, `${Math.round(breadth * 100)}% of tracked coins are up in 24h`));
  }

  /* ---------------- Reconcile ---------------- */
  const lanes: LaneScore[] = LANES.map((ln) => {
    const rs = res.filter((x) => x.lane === ln.id);
    const score = rs.length ? rs.reduce((s, x) => s + x.signal * x.strength, 0) / rs.length : 0;
    return {
      lane: ln.id,
      score,
      label: score > 0.15 ? "Bullish" : score < -0.15 ? "Bearish" : "Neutral",
      bullish: rs.filter((x) => x.signal > 0).length,
      bearish: rs.filter((x) => x.signal < 0).length,
      neutral: rs.filter((x) => x.signal === 0).length,
    };
  });
  const wSum = LANES.reduce((s, l) => s + (res.some((x) => x.lane === l.id) ? l.weight : 0), 0) || 1;
  const score = lanes.reduce((s, l) => s + l.score * (LANES.find((x) => x.id === l.lane)!.weight), 0) / wSum;
  const tech = lanes.find((l) => l.lane === "technical")!.score, struct = lanes.find((l) => l.lane === "structure")!.score;
  const conflict = (tech > 0.2 && struct < -0.2) || (tech < -0.2 && struct > 0.2);
  let action: Action = score >= 0.2 ? "LONG" : score <= -0.2 ? "SHORT" : "WAIT";
  if (conflict) action = "WAIT";
  const directional = res.filter((x) => x.signal !== 0);
  const agree = action === "WAIT" ? 0 : directional.filter((x) => x.signal === (action === "LONG" ? 1 : -1)).length / (directional.length || 1);
  const confidence = Math.round(action === "WAIT" ? clamp(60 - Math.abs(score) * 100, 35, 60) : clamp(32 + 45 * Math.min(1, Math.abs(score) / 0.55) + 20 * agree, 0, 94));

  // regime
  const adxV = last(dmi.adx), atrPct = (A / px) * 100;
  const atrPctHist = a.slice(-120).map((x, i) => x / close[close.length - 120 + i]).filter(Number.isFinite).sort((x, y) => x - y);
  const volRank = atrPctHist.findIndex((x) => x >= A / px) / (atrPctHist.length || 1);
  const trendDir = last(dmi.pdi) > last(dmi.mdi) ? "up" : "down";
  const regime = `${adxV >= 30 ? "Strong " : adxV >= 20 ? "" : "Ranging · "}${adxV >= 20 ? (trendDir === "up" ? "uptrend" : "downtrend") : "no clear trend"} · ${volRank > 0.8 ? "high" : volRank < 0.25 ? "low" : "normal"} volatility`;

  // levels
  const buildLevels = (dir: 1 | -1): Levels => {
    const entry = px;
    let stop: number;
    let zone: [number, number];
    if (dir === 1) {
      const swingLow = L.filter((l) => l.price < px && px - l.price <= 3 * A).slice(-1)[0]?.price;
      const demand = obs.bull[0]?.bottom;
      const base = Math.max(...[swingLow, demand].filter((x): x is number => x !== undefined && x < px && px - x <= 3 * A), px - 1.5 * A);
      stop = clamp(base - 0.25 * A, px - 3 * A, px - 0.9 * A);
      zone = [Math.max(stop + 0.3 * A, Math.min(px, (support[0] ?? px - 0.5 * A) + 0.1 * A, px - 0.4 * A)), px];
    } else {
      const swingHigh = H.filter((h) => h.price > px && h.price - px <= 3 * A).slice(-1)[0]?.price;
      const supply = obs.bear[0]?.top;
      const base = Math.min(...[swingHigh, supply].filter((x): x is number => x !== undefined && x > px && x - px <= 3 * A), px + 1.5 * A);
      stop = clamp(base + 0.25 * A, px + 0.9 * A, px + 3 * A);
      zone = [px, Math.min(stop - 0.3 * A, Math.max(px, (resistance[0] ?? px + 0.5 * A) - 0.1 * A, px + 0.4 * A))];
    }
    const risk = Math.abs(entry - stop);
    const tp1 = entry + dir * 1.5 * risk, tp2 = entry + dir * 2.5 * risk;
    const liq = dir === 1 ? resistance.find((x) => x > tp2) : support.find((x) => x < tp2);
    const tp3 = liq ?? entry + dir * 4 * risk;
    return { entry, entryZone: zone, stop, tp1, tp2, tp3, riskPct: (risk / entry) * 100, rr: [1.5, 2.5, Math.abs(tp3 - entry) / risk] };
  };
  const lv = action === "LONG" ? buildLevels(1) : action === "SHORT" ? buildLevels(-1) : null;

  const top = (sign: number) => res.filter((x) => x.signal === sign).sort((x, y) => y.strength - x.strength).slice(0, 4).map((x) => x.detail);
  const reasons = action === "LONG" ? top(1) : action === "SHORT" ? top(-1) : [
    ...(conflict ? [`Technical lane is ${tech > 0 ? "bullish" : "bearish"} but structure is ${struct > 0 ? "bullish" : "bearish"} — conflicting signals`] : []),
    `Net score ${score >= 0 ? "+" : ""}${score.toFixed(2)} is inside the no-trade band (±0.20)`,
    ...top(score >= 0 ? 1 : -1).slice(0, 2),
  ];
  const invalidation = lv
    ? `Setup is invalid if a candle closes ${action === "LONG" ? "below" : "above"} ${lv.stop.toPrecision(6)}${action === "LONG" && support[0] ? ` (lost support ${support[0].toPrecision(6)})` : action === "SHORT" && resistance[0] ? ` (reclaimed resistance ${resistance[0].toPrecision(6)})` : ""}.`
    : `Wait for a close above ${(resistance[0] ?? px + A).toPrecision(6)} (long) or below ${(support[0] ?? px - A).toPrecision(6)} (short).`;

  return {
    action, score, confidence, price: px, atr: A, atrPct, regime, lanes, strategies: res, levels: lv,
    triggers: { longAbove: resistance[0] ?? px + A, shortBelow: support[0] ?? px - A },
    support, resistance, reasons, invalidation,
    indicators: { rsi: last(r), macdHist: last(m.hist), adx: adxV, ema20: last(e20), ema50: last(e50), ema200: last(e200), vwap: last(vw) },
    mode: ctx.mode ?? "intraday", htfTrend: 0, setup: null, calibration: null, quality: 0,
  };
}

/* ----------------------------------------------------------------------------- */
/* Engine v2: 5-lane bias + validated setup triggers + per-chart self-calibration */
/* ----------------------------------------------------------------------------- */
export const modeForTf = (tf?: string): Mode => (tf === "5m" || tf === "15m" ? "scalp" : tf === "30m" || tf === "1h" || tf === "2h" ? "intraday" : "swing");
export const HOLD_BARS: Record<Mode, number> = { scalp: 32, intraday: 96, swing: 45 };
/** share of trades that reached TP1 (1R) in the walk-forward test on real BTC data */
export const BASE_HIT: Record<Mode, number> = { scalp: 0.4, intraday: 0.66, swing: 0.63 };
/** swing A+ (momentum-confirmed) setups reached TP1 ~72-76% of the time in both test periods */
export const BASE_HIT_APLUS_SWING = 0.7;
const fmtP = (x: number) => x.toPrecision(6);

interface Decision { action: Action; stop: number; setup: Verdict["setup"]; why: string[]; grade?: "A+" | "A" | null; momentum?: Momentum | null }

/** Chooses the trade from the core verdict + the setups that are firing, using only past data */
/**
 * Final decision = base decision + momentum confirmation.
 * Intraday & scalp only trade A+ (momentum-confirmed) setups; swing trades A and A+ (A+ gets higher confidence).
 */
export function decide(core: Verdict, c: Candle[], s: ReturnType<typeof buildSeries>, cal: Record<SetupId, SetupStats> | null, n: number, mode: Mode = "intraday"): Decision {
  const d = decideBase(core, c, s, cal, n, mode);
  if (d.action === "WAIT") return d;
  const dir = d.action === "LONG" ? 1 : -1;
  const m = momentumAt(s, n - 1, dir);
  const grade = m.count >= 3 ? "A+" : "A";
  if (grade === "A" && mode !== "swing") {
    const missing = [!m.checks.move && "a strong push (≥2.2 ATR in 5 bars)", !m.checks.volume && "volume ≥1.7× average", !m.checks.rsi && `RSI ${dir === 1 ? "≥72" : "≤28"}`, !m.checks.volatility && "expanding volatility"].filter(Boolean);
    return { action: "WAIT", stop: 0, setup: null, grade: null, momentum: m, why: [`${d.setup?.name ?? "A"} ${d.action.toLowerCase()} setup is forming, but momentum isn't confirmed yet (${m.count}/4) — waiting for ${missing.slice(0, 2).join(" and ")}`] };
  }
  return { ...d, grade, momentum: m };
}

export function decideBase(core: Verdict, c: Candle[], s: ReturnType<typeof buildSeries>, cal: Record<SetupId, SetupStats> | null, n: number, mode: Mode = "intraday"): Decision {
  const px = c[n - 1].close;
  const htf = s.htfTrend[n - 1];
  const coreDir = core.action === "LONG" ? 1 : core.action === "SHORT" ? -1 : 0;
  let pick: (Trigger & { barsAgo: number }) | null = null;
  for (let b = 0; b < 3 && !pick; b++) {
    const i = n - 1 - b;
    for (const t of detectAt(s, i)) {
      if (t.id === "macd") continue; // failed out-of-sample on real BTC data (kept for the strategy lab only)
      const st = cal?.[t.id];
      if (cal && !(st && st.n >= 3 && st.exp > 0)) continue; // self-calibration: only setups that work on THIS chart
      const R = Math.abs(t.entry - t.stop);
      const moved = (t.dir * (px - t.entry)) / R;
      let stopped = false;
      for (let j = i + 1; j < n; j++) if (t.dir === 1 ? c[j].low <= t.stop : c[j].high >= t.stop) stopped = true;
      if (stopped || moved > 0.6 || moved < -0.6) continue; // stale
      pick = { ...t, barsAgo: b };
      break;
    }
  }
  if (pick && coreDir === -pick.dir)
    return { action: "WAIT", stop: 0, setup: null, why: [`${SETUP_INFO[pick.id].name} says ${pick.dir === 1 ? "LONG" : "SHORT"} but the 26-strategy bias says ${core.action} — conflicting, standing aside`] };
  // scalping is fee-sensitive: demand a validated trigger that agrees with the bias AND the higher timeframe
  if (mode === "scalp" && pick && (htf !== pick.dir || core.score * pick.dir <= 0))
    return { action: "WAIT", stop: 0, setup: null, why: [`${SETUP_INFO[pick.id].name} fired, but for a scalp it needs the higher timeframe and the lanes to agree too`] };
  if (pick) {
    const st = cal?.[pick.id] ?? null;
    return {
      action: pick.dir === 1 ? "LONG" : "SHORT",
      stop: pick.stop,
      setup: { id: pick.id, name: SETUP_INFO[pick.id].name, desc: SETUP_INFO[pick.id].desc, barsAgo: pick.barsAgo, stats: st ? { n: st.n, win: st.win, exp: st.exp } : null },
      why: [],
    };
  }
  if (coreDir !== 0 && core.levels) {
    if (mode === "scalp") return { action: "WAIT", stop: 0, setup: null, why: ["Bias is " + core.action.toLowerCase() + ", but scalps are only taken on a validated trigger — wait for one"] };
    if (htf === -coreDir) return { action: "WAIT", stop: 0, setup: null, why: [`Lanes lean ${core.action} but the higher-timeframe trend points the other way — no counter-trend trade`] };
    return { action: core.action, stop: core.levels.stop, setup: { id: "confluence", name: "Multi-strategy confluence", desc: "The weighted vote of all strategies clears the trade threshold with the higher timeframe not against it", barsAgo: 0, stats: null }, why: [] };
  }
  return { action: "WAIT", stop: 0, setup: null, why: [] };
}

export function analyze(all: Candle[], ctx: EngineContext = {}): Verdict | null {
  const core = analyzeCore(all, ctx);
  if (!core) return null;
  const mode = ctx.mode ?? "intraday";
  const tf = ctx.tf ?? (mode === "swing" ? "4h" : mode === "intraday" ? "1h" : "15m");
  const n = all.length;
  const s = buildSeries(all.slice(-1000), ctx.htf);
  const v: Verdict = { ...core, mode, htfTrend: s.htfTrend[s.c.length - 1] as -1 | 0 | 1, calibration: null, setup: null, grade: null, momentum: null };

  // which series carries the setup: the chart itself on 30m–1D; 5m/15m borrow the nearest higher timeframe
  const own = isSwingTf(tf);
  const day = tf === "1d" ? all : ctx.day ?? dailyFrom(all);
  let swTf: SwingTf = own ? (tf as SwingTf) : "1h";
  let sc: Candle[] | null = own ? all : ctx.h1 ?? ctx.h4 ?? null;
  if (!own) {
    const opts: [SwingTf, Candle[] | null | undefined][] = [["1h", ctx.h1], ["4h", ctx.h4]];
    const live = opts.find(([t, c]) => c && c.length > SWING[t].N + 30 && activeSwing(c, day, t));
    if (live) { swTf = live[0]; sc = live[1]!; }
    else if (!ctx.h1 && ctx.h4) swTf = "4h";
  }
  const inst: Inst = ctx.inst ?? "crypto";
  // every validated setup live right now: on this chart (30m–1D), or borrowed from 1H / 4H on 5m / 15m
  let live: LiveSetup[] = [];
  if (day) {
    if (own) live = liveSetups(all, day, tf, inst);
    else for (const [t, c] of [["1h", ctx.h1], ["4h", ctx.h4]] as [string, Candle[] | null | undefined][]) if (c && c.length > 150) live.push(...liveSetups(c, day, t, inst));
    live.sort((a, b) => b.stats.avgR - a.stats.avgR || a.barsAgo - b.barsAgo);
  }
  const weak = inst === "crypto" && !live.length && sc && day ? activeSwing(sc, day, swTf, 3, true) : null;
  const rec = inst === "crypto" && sc && day ? swingTrack(sc, day, swTf, Math.min(sc.length, 1000)) : null;
  const trig = inst === "crypto" && sc && day ? nextTrigger(sc, day, swTf) : null;
  const base0 = SWING_STATS[swTf];
  try { v.read = marketRead(all, tf === "1d" ? null : day, ctx.htf ?? null, tf); } catch { v.read = null; }
  const lbl = SWING[swTf].label;

  if (live.length) return setupVerdict(v, live[0], live.slice(1), core, tf, own, live[0].key === "brk" && rec && rec.n >= 5 ? { n: rec.n, win: rec.win, exp: rec.avgR } : null);

  v.action = "WAIT";
  v.levels = null;
  v.quality = 0;
  v.confidence = Math.min(core.confidence, 55);
  const dd = trig?.daily.dir ?? 0;
  if (trig) v.triggers = { longAbove: trig.longAbove, shortBelow: trig.shortBelow };
  if (trig && sc) {
    const A = atr(sc), aN = A[A.length - 1], last = sc[sc.length - 1].close;
    const level = dd === -1 ? trig.shortBelow : trig.longAbove;
    v.watch = { dir: dd, level, distAtr: dd === 0 ? 99 : Math.abs(level - last) / (aN || 1), tf: lbl };
  }
  const tested = own ? bookFor(tf, inst).map((b) => b.name) : [];
  const why = inst === "gold"
    ? [`No validated gold setup is live on ${tf.toUpperCase()} right now.${tested.length ? ` Setups that passed the gold test on this timeframe: ${tested.join(", ")} — CoinLens alerts you the moment one fires.` : " No strategy passed the gold test on this timeframe — use 1H, 2H, 4H, 6H or 12H for gold setups."}`]
    : [
        `No validated setup is live right now. On ${lbl} CoinLens watches the trend breakout${isRetestTf(swTf) ? ", the breakout retest" : ""}${tested.length ? `, ${tested.join(", ")}` : ""} — each passed the out-of-sample test on 10 coins (fees included).`,
        dd === 1 ? `Daily trend is UP — the breakout LONG triggers if a ${lbl} candle closes above ${fmtP(trig!.longAbove)} on normal volume.`
          : dd === -1 ? `Daily trend is DOWN — the breakdown SHORT triggers if a ${lbl} candle closes below ${fmtP(trig!.shortBelow)} on normal volume.`
          : "Daily trend is mixed (price, EMA50 and EMA200 not lined up) — trend setups stay off until it aligns.",
      ];
  if (weak) why.unshift(`A ${lbl} ${weak.dir === 1 ? "breakout" : "breakdown"} just happened, but it's WEAK (closed only ${weak.push.toFixed(2)} ATR past the level, volume ${weak.volX.toFixed(1)}×) — weak breakouts lost money after fees in testing, so it's skipped.`);
  if (!own) why.push(`On ${tf.toUpperCase()} every one of the 16 strategies lost money after fees in testing (10 coins + gold), so this chart shows the 1H / 4H setups — see the market read below for levels.`);
  v.reasons = [...why, ...core.reasons.filter((r) => !/^Net score/.test(r)).slice(0, 2)];
  v.invalidation = dd === 1 ? `Watch for a ${lbl} close above ${fmtP(trig!.longAbove)}.` : dd === -1 ? `Watch for a ${lbl} close below ${fmtP(trig!.shortBelow)}.` : inst === "gold" ? "Set an alert — gold setups fire a few times a month per timeframe." : "Wait for the daily trend to line up (close > EMA50 > EMA200 for longs, the reverse for shorts).";
  return v;
}

/** Verdict for any live validated setup (breakout, retest or Strategy Book) */
function setupVerdict(v: Verdict, s: LiveSetup, others: LiveSetup[], core: NonNullable<ReturnType<typeof analyzeCore>>, tf: string, own: boolean, ownRec: { n: number; win: number; exp: number } | null): Verdict {
  const dir = s.dir, entry = s.entry, risk = s.risk, TF = s.tf.endsWith("m") ? s.tf : s.tf.toUpperCase();
  v.action = dir === 1 ? "LONG" : "SHORT";
  v.strength = { tier: s.label === "Strong setup" ? "strong" : "good", label: s.label, hit: s.stats.win, avgR: s.stats.avgR, n: s.stats.n };
  v.levels = { entry, entryZone: s.pending ? [entry, entry] : dir === 1 ? [entry - 0.25 * risk, entry + 0.1 * risk] : [entry - 0.1 * risk, entry + 0.25 * risk], stop: s.stop, tp1: s.tp1, tp2: s.tp2, tp3: entry + dir * s.rr[1] * 1.5 * risk, riskPct: (risk / entry) * 100, rr: [s.rr[0], s.rr[1], s.rr[1] * 1.5], limit: s.pending ? { expiresIn: s.expiresIn ?? 1 } : null };
  v.setup = { id: "trend", name: s.name, desc: s.detail, barsAgo: s.barsAgo, stats: ownRec, tested: { n: s.stats.n, win: s.stats.win, avgR: s.stats.avgR, coins: s.stats.coins, tf: TF } };
  const p = ownRec ? (ownRec.win * ownRec.n + s.stats.win * 20) / (ownRec.n + 20) : s.stats.win;
  v.confidence = Math.round(clamp(p * 100, 45, 75));
  v.quality = Math.round(100 * clamp(0.5 + 0.25 * clamp((core.score * dir) / 0.3, -1, 1) + 0.25 * clamp(s.stats.avgR / 0.25, -1, 1) + (others.some((o) => o.dir === dir) ? 0.1 : 0) - (others.some((o) => o.dir === -dir) ? 0.15 : 0), 0, 1));
  const agree = others.filter((o) => o.dir === dir), against = others.filter((o) => o.dir === -dir);
  const flow = core.strategies.filter((x) => x.signal === dir).sort((a, b) => b.strength - a.strength).slice(0, 2).map((x) => x.detail);
  v.reasons = [
    `${s.label} · ${s.name}: ${s.detail}`,
    `Tested out-of-sample${s.stats.coins === "gold" ? " on gold (2018–2022)" : ` on 10 coins, profitable on ${s.stats.coins}`}: ${s.stats.n} trades, ${Math.round(s.stats.win * 100)}% reached TP1 (${s.rr[0]}R), ${s.stats.avgR >= 0 ? "+" : ""}${s.stats.avgR.toFixed(2)}R per trade after fees${ownRec ? ` · on this coin: ${ownRec.n} trades, ${Math.round(ownRec.win * 100)}% / ${ownRec.exp >= 0 ? "+" : ""}${ownRec.exp.toFixed(2)}R` : ""}.`,
    ...(agree.length ? [`Confluence: ${agree.map((o) => o.name).join(", ")} ${agree.length > 1 ? "are" : "is"} also live in the same direction.`] : []),
    ...(against.length ? [`Conflict: ${against.map((o) => o.name).join(", ")} points the other way — consider half size.`] : []),
    ...(!own ? [`Shown on your ${tf.toUpperCase()} chart — ${tf.toUpperCase()} signals alone had no edge after fees, so CoinLens uses the ${TF} setup and you can time the entry on ${tf.toUpperCase()}.`] : []),
    ...flow,
  ].slice(0, 6);
  if (core.score * dir < -0.2) v.reasons.push("Caution: the short-term lanes lean the other way — consider half size.");
  v.invalidation = s.pending
    ? `Place a ${dir === 1 ? "buy" : "sell"} LIMIT at ${fmtP(entry)} — valid for ${s.expiresIn} more ${TF} candle${s.expiresIn === 1 ? "" : "s"}; cancel if not filled. Stop ${fmtP(s.stop)}. Book 50% at TP1 (${s.rr[0]}R), stop to entry, rest to TP2 (${s.rr[1]}R).`
    : `Invalid if price trades ${dir === 1 ? "below" : "above"} ${fmtP(s.stop)}. Book 50% at TP1 (${s.rr[0]}R) and move the stop to entry; let the rest run to TP2 (${s.rr[1]}R). Close anything still open after ${s.hold} ${TF} candles. Don't chase: skip it if price is already past ${fmtP(entry + dir * 0.35 * risk)}.`;
  return v;
}

/* ----------------------------------------------------------------------------- */
/* Track record: walk-forward replay of the full v2 decision on this chart        */
/* ----------------------------------------------------------------------------- */
export interface TrackRecord { signals: number; wins: number; losses: number; expired: number; winRate: number; avgR: number; totalR: number; samples: { time: number; action: Action; outcome: "win" | "loss" | "open"; r: number }[] }

export function trackRecord(c: Candle[], opts: { htf?: Candle[] | null; mode?: Mode; bars?: number; tf?: string; day?: Candle[] | null; h4?: Candle[] | null; h1?: Candle[] | null } = {}): TrackRecord {
  const tf = opts.tf ?? (opts.mode === "swing" ? "4h" : opts.mode === "intraday" ? "1h" : "15m");
  const own = isSwingTf(tf);
  const swTf: SwingTf = own ? (tf as SwingTf) : opts.h1 ? "1h" : "4h";
  const sc = own ? c : opts.h1 ?? opts.h4 ?? null;
  const day = tf === "1d" ? c : opts.day ?? (sc ? dailyFrom(sc) : null);
  if (!sc || !day) return { signals: 0, wins: 0, losses: 0, expired: 0, winRate: 0, avgR: 0, totalR: 0, samples: [] };
  const r = swingTrack(sc, day, swTf, Math.min(sc.length, Math.max(opts.bars ?? 1000, 1000)));
  return { signals: r.n, wins: r.wins, losses: r.losses, expired: r.expired, winRate: r.win, avgR: r.avgR, totalR: r.totalR, samples: r.samples.map((x) => ({ time: x.time, action: x.dir === 1 ? "LONG" : "SHORT", outcome: x.outcome, r: x.r })) };
}
