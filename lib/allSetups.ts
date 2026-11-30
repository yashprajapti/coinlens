/**
 * One list of every validated setup that is live on a chart right now — trend breakouts (with the 4H pullback entry),
 * breakout retests and the Strategy Book (MACD, Ichimoku, Supertrend, Stoch-RSI, NR7, inside bar, EMA cross,
 * Bollinger squeeze, and the gold-specific set). Used by the engine, the all-timeframe strip, alerts and the scanner.
 */
import type { Candle } from "./market";
import { activeSwing, isSwingTf, LIMIT_ENTRY, SWING, SWING_RR, SWING_STATS, TIER_STATS, type SwingTf } from "./swing";
import { activeRetest, isRetestTf, RETEST, RETEST_STATS } from "./retest";
import { bookFor, HOLD, HTF_SEC, liveBook, resample, type Inst } from "./strategies";
import { aiPicks, AI_STATS } from "./ai";

export interface LiveSetup {
  key: string; name: string; tf: string; dir: 1 | -1; entry: number; stop: number; tp1: number; tp2: number; rr: [number, number]; risk: number;
  label: "Strong setup" | "Good setup"; stats: { n: number; win: number; avgR: number; coins: string }; barsAgo: number; time: number; hold: number;
  pending?: boolean; expiresIn?: number; detail: string;
}
const TFL = (tf: string) => (tf.endsWith("m") ? tf : tf.toUpperCase());

/** HTF candles for the book's "daily+htf" filter: daily for 4H+, otherwise aggregated from the chart itself */
export const htfFor = (c: Candle[], day: Candle[] | null, tf: string) => (HTF_SEC[tf] === 86400 ? day : resample(c, HTF_SEC[tf]));

export function liveSetups(c: Candle[], day: Candle[] | null, tf: string, inst: Inst = "crypto"): LiveSetup[] {
  const out: LiveSetup[] = [];
  if (!day || c.length < 120) return out;
  if (inst === "crypto" && isSwingTf(tf)) {
    const s = activeSwing(c, day, tf as SwingTf);
    if (s) {
      const ts = TIER_STATS[`${tf}:${s.tier}`] ?? { ...SWING_STATS[tf as SwingTf], label: "Good setup" };
      out.push({
        key: "brk", name: `${SWING[tf as SwingTf].label} trend breakout${s.pending ? " · pullback entry" : ""}`, tf, dir: s.dir, entry: s.entry, stop: s.stop, tp1: s.tp1, tp2: s.tp2, rr: SWING_RR, risk: s.risk,
        label: ts.label as LiveSetup["label"], stats: { n: ts.n, win: ts.win, avgR: ts.avgR, coins: SWING_STATS[tf as SwingTf].coins }, barsAgo: s.barsAgo, time: s.time, hold: SWING[tf as SwingTf].H,
        pending: LIMIT_ENTRY[tf as SwingTf] ? !!s.pending : undefined, expiresIn: s.expiresIn,
        detail: s.pending
          ? `${TFL(tf)} closed ${s.dir === 1 ? "above the " + SWING[tf as SwingTf].N + "-bar high" : "below the " + SWING[tf as SwingTf].N + "-bar low"} (${s.level.toPrecision(6)}). Don't chase the spike: a limit order halfway back toward the stop fills on the dip — valid for ${s.expiresIn} more candle${s.expiresIn === 1 ? "" : "s"}, then skip.`
          : `${TFL(tf)} closed ${s.dir === 1 ? "above the " + SWING[tf as SwingTf].N + "-bar high" : "below the " + SWING[tf as SwingTf].N + "-bar low"} (${s.level.toPrecision(6)}) on ${s.volX.toFixed(1)}× volume${s.filled ? " — the pullback entry has filled" : ""}.`,
      });
    }
    if (isRetestTf(tf)) {
      const r = activeRetest(c, day, tf);
      if (r) {
        const st = RETEST_STATS[tf];
        out.push({ key: "rt", name: `${TFL(tf)} breakout retest`, tf, dir: r.dir, entry: r.entry, stop: r.stop, tp1: r.tp1, tp2: r.tp2, rr: SWING_RR, risk: r.risk, label: r.tier === "strong" ? "Strong setup" : "Good setup", stats: st, barsAgo: r.barsAgo, time: r.time, hold: RETEST[tf].H, detail: `Price broke ${r.level.toPrecision(6)}, came back to it and closed ${r.dir === 1 ? "above" : "below"} again — ${r.dir === 1 ? "buyers" : "sellers"} defended the level.` });
      }
    }
  }
  for (const b of liveBook(c, day, htfFor(c, day, tf), tf, inst)) {
    const e = b.entry;
    out.push({
      key: `book:${e.strat}`, name: `${TFL(tf)} ${e.name}`, tf, dir: b.dir, entry: b.price, stop: b.stop, tp1: b.tp1, tp2: b.tp2, rr: e.rr, risk: b.risk,
      label: inst === "crypto" && e.stats.avgR >= 0.12 ? "Strong setup" : "Good setup", stats: e.stats, barsAgo: b.barsAgo, time: b.time, hold: HOLD[tf],
      detail: `${e.name} fired ${b.barsAgo ? `${b.barsAgo} candle${b.barsAgo > 1 ? "s" : ""} ago` : "on the last closed candle"}${e.flt === "daily" ? ", with the daily trend" : e.flt === "daily+htf" ? ", with the daily and higher-timeframe trend" : ""}.`,
    });
  }
  // AI picks (crypto, 1H / 6H / 12H): the model's top-5% signal on one of the last 3 closed candles
  if (inst === "crypto" && AI_STATS[tf]) {
    const picks = aiPicks(c, day, tf, c.length - 3).sort((a, b) => b.i - a.i || b.score - a.score);
    const p = picks[0];
    if (p) {
      let dead = false;
      for (let j = p.i + 1; j < c.length && !dead; j++) if (p.dir === 1 ? c[j].low <= p.stop || c[j].high >= p.tp1 : c[j].high >= p.stop || c[j].low <= p.tp1) dead = true;
      const movedR = (p.dir * (c[c.length - 1].close - p.entry)) / p.risk;
      if (!dead && movedR <= 0.35) {
        const st = AI_STATS[tf];
        out.push({
          key: "ai", name: `${TFL(tf)} AI pick`, tf, dir: p.dir, entry: p.entry, stop: p.stop, tp1: p.tp1, tp2: p.tp2, rr: [0.8, 4], risk: p.risk,
          label: st.avgR >= 0.12 ? "Strong setup" : "Good setup", stats: st, barsAgo: c.length - 1 - p.i, time: p.time, hold: HOLD[tf],
          detail: `The AI model scored this ${p.strat === "brk" ? "breakout" : p.strat === "rt" ? "retest" : p.strat} signal in the top 5% of all signals it has seen (score ${p.score.toFixed(2)} vs cut-off ${p.thr.toFixed(2)}) — it weighs 25 features: trend, volatility, momentum, VWAP, session and higher-timeframe direction.`,
        });
      }
    }
  }
  // best first: strongest tested edge, then freshest
  return out.sort((a, b) => b.stats.avgR - a.stats.avgR || a.barsAgo - b.barsAgo);
}

/** stored signal tier ("strong:brk", "good:book:macd", old rows "strong"/"rt-good") → label, exits, hold, limit window */
export function tierInfo(tf: string, tier: string): { label: string; rr: [number, number]; H: number; limitM?: number } {
  const [str, ...rest] = tier.split(":"), key = rest.join(":");
  const label = str === "strong" || str === "rt-strong" ? "Strong setup" : "Good setup";
  if (key.startsWith("book:")) {
    const b = bookFor(tf, "crypto").concat(bookFor(tf, "gold")).find((x) => x.strat === key.slice(5));
    return { label, rr: b?.rr ?? SWING_RR, H: HOLD[tf] ?? 40 };
  }
  if (key === "rt" || str.startsWith("rt-")) return { label: `${label} · retest`, rr: SWING_RR, H: isRetestTf(tf) ? RETEST[tf].H : 40 };
  const lim = isSwingTf(tf) ? LIMIT_ENTRY[tf as SwingTf] : undefined;
  return { label, rr: SWING_RR, H: isSwingTf(tf) ? SWING[tf as SwingTf].H : 45, limitM: key === "brk-limit" && lim ? lim.M : undefined };
}
export const tierOfSetup = (s: LiveSetup) => `${s.label === "Strong setup" ? "strong" : "good"}:${s.key === "brk" && s.pending !== undefined ? "brk-limit" : s.key}`;
