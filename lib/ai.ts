/**
 * CoinLens AI picks — a gradient-boosted model (LightGBM, 300 trees) that scores every raw signal from 15 strategies
 * using 25 features of the market at that moment (volatility rank, trend distances, momentum, RSI, ADX, VWAP, MACD,
 * Supertrend, Heikin-Ashi, daily / higher-timeframe trend, session hour…) and only lets the top 5% through.
 *
 * Trained on the first 45% of 10 coins' history, cut-off chosen on 45–60%, judged on the last 40% (never seen),
 * one trade at a time per coin, fees included (.scratch/ml.py → honest()):
 *   1H : 2,140 trades · 61% closed green · +0.10R per trade · profitable on 10/10 coins · ~3 trades a day across 10 coins
 *   6H :   579 trades · 57%               · +0.09R            · 7/10
 *   12H:   324 trades · 63%               · +0.21R            · 9/10
 * On 15m / 30m / 2H / 4H / 1D the model did not beat costs out-of-sample, so it is not used there.
 * Models live in /public/ai-models.json and are loaded once (≈0.8 MB, cached by the browser).
 */
import type { Candle } from "./market";
import { atrP, dailyAligned, emaS, htfAligned, indicators, roll, shift, signalAt, wild, HTF_SEC, resample, type Ind } from "./strategies";

type Node = { v: number } | { f: number; t: number; d: number; m: string; l: Node; r: Node };
type Model = { thr: number; trees: Node[] };
let MODELS: Record<string, Model> | null = null;
let loading: Promise<void> | null = null;

export const AI_TFS = ["1h", "6h", "12h"] as const;
export const AI_STATS: Record<string, { n: number; win: number; avgR: number; coins: string }> = {
  "1h": { n: 2140, win: 0.613, avgR: 0.096, coins: "10/10" },
  "6h": { n: 579, win: 0.568, avgR: 0.087, coins: "7/10" },
  "12h": { n: 324, win: 0.63, avgR: 0.215, coins: "9/10" },
};
export const aiReady = () => !!MODELS;
export const setAiModels = (m: Record<string, Model>) => { MODELS = m; };
/** load the models once (browser: fetch from /public; server: pass the site URL) */
export function loadAiModels(base = ""): Promise<void> {
  if (MODELS) return Promise.resolve();
  if (!loading) loading = fetch(`${base}/ai-models.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) MODELS = j; }).catch(() => { loading = null; });
  return loading;
}

function predict(m: Model, x: number[]) {
  let s = 0;
  for (const t of m.trees) {
    let n: Node = t;
    while (!("v" in n)) {
      let v = x[n.f];
      if (!Number.isFinite(v)) v = 0; // LightGBM missing_type None → NaN treated as 0
      n = v <= n.t ? n.l : n.r;
    }
    s += n.v;
  }
  return s;
}

/* ------------------------------ features (mirror .scratch/ml.py) ------------------------------ */
const SNAMES = ["brk", "rt", "emax", "macd", "rsi2", "bbsq", "st", "ich", "ib", "engulf", "vwapr", "stoch", "kelt", "nr7", "ha"];
const P0: Record<string, Record<string, number>> = { brk: { N: 20 }, rt: { N: 20, K: 10 }, emax: { fast: 9 }, macd: { zero: 0 }, rsi2: { lvl: 5 }, bbsq: { vol: 1 }, engulf: { lb: 5 }, vwapr: { z: 2 } };
const SIGNED = [5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 22]; // d20 d50 d200 e50s mom12 mom48 vw macdh st ha up hup body

function rankPct(x: number[], n: number) {
  return x.map((v, i) => {
    if (i + 1 < n || !Number.isFinite(v)) return NaN;
    let less = 0, eq = 0;
    for (let j = i + 1 - n; j <= i; j++) { const w = x[j]; if (!Number.isFinite(w)) return NaN; if (w < v) less++; else if (w === v) eq++; }
    return (less + (eq + 1) / 2) / n;
  });
}

interface Extra { e9: number[]; e21: number[]; adx: number[]; vw: number[]; ha: number[]; atrRank: number[]; bbwRank: number[]; rngPos: number[]; up: number[]; hup: number[]; bbq: number[]; rng: number[]; lu: number[]; ld: number[]; ru: boolean[]; rd: boolean[]; bo: boolean[]; bd: boolean[] }
function extra(cs: Candle[], I: Ind, day: Candle[], htf: Candle[]): Extra {
  const { c, h, l, o, a, v } = I, n = cs.length;
  const e9 = emaS(c, 9), e21 = emaS(c, 21);
  const pdm = cs.map((_, i) => { if (!i) return 0; const u = h[i] - h[i - 1], d = l[i - 1] - l[i]; return u > d && u > 0 ? u : 0; });
  const mdm = cs.map((_, i) => { if (!i) return 0; const u = h[i] - h[i - 1], d = l[i - 1] - l[i]; return d > u && d > 0 ? d : 0; });
  const pS = wild(pdm, 14), mS = wild(mdm, 14);
  const pdi = pS.map((x, i) => (100 * x) / a[i]), mdi = mS.map((x, i) => (100 * x) / a[i]);
  const adx = wild(pdi.map((x, i) => (100 * Math.abs(x - mdi[i])) / (x + mdi[i])), 14);
  const tp = cs.map((k) => (k.high + k.low + k.close) / 3), pv = tp.map((x, i) => x * v[i]);
  const sPv = roll(pv, 50, (w) => w.reduce((s, x) => s + x, 0)), sV = roll(v, 50, (w) => w.reduce((s, x) => s + x, 0));
  const vw = sPv.map((x, i) => x / sV[i]);
  const hc = cs.map((k) => (k.open + k.high + k.low + k.close) / 4), hv = new Array(n).fill(0); hv[0] = (o[0] + c[0]) / 2;
  for (let i = 1; i < n; i++) hv[i] = (hv[i - 1] + hc[i - 1]) / 2;
  const ha = hc.map((x, i) => Math.sign(x - hv[i]));
  const atrp = a.map((x, i) => (x / c[i]) * 100);
  const lo48 = roll(l, 48, (w) => Math.min(...w)), hi48 = roll(h, 48, (w) => Math.max(...w));
  const rngPos = c.map((x, i) => (x - lo48[i]) / (hi48[i] - lo48[i] + 1e-12));
  const quant = (w: number[], q: number) => { const s = [...w].sort((p, r) => p - r); if (s.some((z) => !Number.isFinite(z))) return NaN; const pos = (s.length - 1) * q, lo = Math.floor(pos); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo); };
  const bbq = shift(roll(I.bbw, 120, (w) => quant(w, 0.15)));
  // lab retest (N=20, K=10)
  const N = 20, K = 10, hh = shift(roll(h, N, (w) => Math.max(...w))), ll = shift(roll(l, N, (w) => Math.min(...w)));
  const vxOk = I.vx.map((x) => x >= 1);
  const bo = c.map((x, i) => x > hh[i] && vxOk[i]), bd = c.map((x, i) => x < ll[i] && vxOk[i]);
  const ffill = (src: number[], mask: boolean[]) => { const out = new Array(n).fill(NaN); let last = NaN, age = 1e9; for (let i = 0; i < n; i++) { if (mask[i]) { last = src[i]; age = 0; } else age++; out[i] = age <= K ? last : NaN; } return out; };
  const lu = shift(ffill(hh, bo)), ld = shift(ffill(ll, bd));
  const recent = (m: boolean[]) => m.map((_, i) => { for (let j = Math.max(0, i - K); j < i; j++) if (m[j]) return true; return false; });
  return { e9, e21, adx, vw, ha, atrRank: rankPct(atrp, 200), bbwRank: rankPct(I.bbw, 200), rngPos, up: dailyAligned(cs, day), hup: htfAligned(cs, htf), bbq, rng: h.map((x, i) => x - l[i]), lu, ld, ru: recent(bo), rd: recent(bd), bo, bd };
}

function rawSignal(I: Ind, X: Extra, i: number, s: string): { dir: 1 | -1; stop: number | null } | null {
  const { c, o, l, h, a } = I;
  switch (s) {
    case "emax": { const f = X.e9, sl = X.e21; return f[i] > sl[i] && f[i - 1] <= sl[i - 1] ? { dir: 1, stop: null } : f[i] < sl[i] && f[i - 1] >= sl[i - 1] ? { dir: -1, stop: null } : null; }
    case "rt": {
      const L = X.ru[i] && l[i] <= X.lu[i] + 0.15 * a[i] && c[i] > X.lu[i] && !X.bo[i];
      const S = X.rd[i] && h[i] >= X.ld[i] - 0.15 * a[i] && c[i] < X.ld[i] && !X.bd[i];
      return L ? { dir: 1, stop: X.lu[i] - 2 * a[i] } : S ? { dir: -1, stop: X.ld[i] + 2 * a[i] } : null;
    }
    case "vwapr": {
      const z = (c[i] - X.vw[i]) / a[i];
      if (z < -2 && I.r14[i] < 30 && c[i] > o[i]) return { dir: 1, stop: l[i] - 0.3 * a[i] };
      if (z > 2 && I.r14[i] > 70 && c[i] < o[i]) return { dir: -1, stop: h[i] + 0.3 * a[i] };
      return null;
    }
    case "kelt": {
      if (X.adx[i] > 25 && I.e20[i] > I.e50[i] && l[i] <= I.e20[i] && c[i] > I.e20[i] && c[i] > o[i]) return { dir: 1, stop: null };
      if (X.adx[i] > 25 && I.e20[i] < I.e50[i] && h[i] >= I.e20[i] && c[i] < I.e20[i] && c[i] < o[i]) return { dir: -1, stop: null };
      return null;
    }
    case "ha": {
      if (X.ha[i] === 1 && X.ha[i - 1] === -1 && X.ha[i - 2] === -1 && c[i] > I.e50[i]) return { dir: 1, stop: null };
      if (X.ha[i] === -1 && X.ha[i - 1] === 1 && X.ha[i - 2] === 1 && c[i] < I.e50[i]) return { dir: -1, stop: null };
      return null;
    }
    default: return signalAt(I, i, s, P0[s] ?? {}, X.bbq, X.rng);
  }
}

function featureRow(cs: Candle[], I: Ind, X: Extra, i: number, dir: number, si: number) {
  const c = I.c, a = I.a;
  const t = new Date(cs[i].time * 1000);
  const f = [
    (a[i] / c[i]) * 100, X.atrRank[i], I.r14[i], I.r2[i], X.adx[i],
    (c[i] - I.e20[i]) / a[i], (c[i] - I.e50[i]) / a[i], (c[i] - I.e200[i]) / a[i], (I.e50[i] - I.e50[i - 10]) / a[i],
    X.bbwRank[i], Number.isFinite(I.vx[i]) ? Math.min(10, Math.max(0, I.vx[i])) : NaN,
    (c[i] - c[i - 12]) / a[i], (c[i] - c[i - 48]) / a[i], X.rngPos[i], (c[i] - X.vw[i]) / a[i], (I.macd[i] - I.msig[i]) / a[i],
    I.st[i], X.ha[i], X.up[i], X.hup[i], t.getUTCHours(), (t.getUTCDay() + 6) % 7, (c[i] - I.o[i]) / a[i],
    dir, si,
  ];
  for (const k of SIGNED) f[k] = f[k] * dir;
  return f;
}

export interface AiPick { i: number; time: number; dir: 1 | -1; strat: string; score: number; thr: number; entry: number; stop: number; risk: number; tp1: number; tp2: number }

/** all AI picks on this series from bar `from` (closed candles). Empty if the model for this timeframe isn't loaded. */
export function aiPicks(cs: Candle[], day: Candle[] | null, tf: string, from = 0, all = false): AiPick[] {
  const m = MODELS?.[tf];
  if (!m || !day || cs.length < 300) return [];
  const I = indicators(cs);
  const X = extra(cs, I, day, HTF_SEC[tf] === 86400 ? day : resample(cs, HTF_SEC[tf]));
  const out: AiPick[] = [];
  for (let i = Math.max(251, from); i < cs.length; i++) {
    for (let si = 0; si < SNAMES.length; si++) {
      const sig = rawSignal(I, X, i, SNAMES[si]);
      if (!sig) continue;
      const e = I.c[i], aa = I.a[i];
      let stop = e - sig.dir * 2 * aa;
      if (sig.stop !== null && Number.isFinite(sig.stop) && (e - sig.stop) * sig.dir > 0.4 * aa && (e - sig.stop) * sig.dir < 4 * aa) stop = sig.stop;
      const score = predict(m, featureRow(cs, I, X, i, sig.dir, si));
      if (!all && score < m.thr) continue;
      const risk = (e - stop) * sig.dir;
      if (!(risk > 0)) continue;
      const p: AiPick = { i, time: cs[i].time, dir: sig.dir, strat: SNAMES[si], score, thr: m.thr, entry: e, stop, risk, tp1: e + sig.dir * 0.8 * risk, tp2: e + sig.dir * 4 * risk };
      out.push(p);
    }
  }
  return out;
}

/** features + score for a given bar/strategy/direction — used by the parity test */
export function _debugFeatures(cs: Candle[], day: Candle[], tf: string, i: number, dir: number, si: number) {
  const I = indicators(cs); const X = extra(cs, I, day, HTF_SEC[tf] === 86400 ? day : resample(cs, HTF_SEC[tf]));
  const f = featureRow(cs, I, X, i, dir, si); return { f, p: MODELS?.[tf] ? predict(MODELS[tf], f) : NaN, sig: rawSignal(I, X, i, SNAMES[si]) };
}
export const _atr = atrP;
