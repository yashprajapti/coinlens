/**
 * Live proof — forward test on data the research never saw.
 * Every rule in CoinLens was built on candles up to RESEARCH_END. Each signal after that date is a genuine
 * out-of-sample trade: here it is replayed on real exchange candles with the exact plan (stop, 50% at TP1 →
 * stop to entry, rest at TP2, time exit, 4H limit entry), fees included, one trade at a time per setup per coin.
 */
import type { Candle } from "./market";
import { LIMIT_ENTRY, SWING, SWING_RR, swingSignals, isSwingTf, type SwingTf } from "./swing";
import { retestSignals, RETEST, isRetestTf } from "./retest";
import { bookFor, bookSignals, HOLD, HTF_SEC, resample, type Inst } from "./strategies";
import { aiPicks, AI_STATS } from "./ai";
import { simulateTrade } from "./setups";

export const RESEARCH_END = Date.UTC(2026, 8, 27) / 1000; // 27 Sep 2026 — last candle used to build any rule

export interface ProofTrade {
  key: string; name: string; tf: string; symbol: string; dir: 1 | -1; time: number; entry: number; stop: number; rr: [number, number];
  status: "closed" | "running" | "unfilled"; r: number; outcome: string; tp1: boolean;
}

const TFL = (tf: string) => (tf.endsWith("m") ? tf : tf.toUpperCase());

export function forwardTest(symbol: string, c: Candle[], day: Candle[], tf: string, inst: Inst, from = RESEARCH_END): ProofTrade[] {
  const out: ProofTrade[] = [];
  if (c.length < 300) return out;
  const i0 = c.findIndex((k) => k.time >= from);
  if (i0 < 0) return out;
  const fee = inst === "gold" ? 0.03 : 0.05;
  const run = (key: string, name: string, sigs: { i: number; dir: 1 | -1; entry: number; stop: number }[], rr: [number, number], H: number, limit?: { x: number; M: number }) => {
    let busy = -1;
    for (const s of sigs) {
      if (s.i < i0 || s.i < busy) continue;
      let at = s.i, entry = s.entry;
      const risk0 = Math.abs(s.entry - s.stop);
      if (limit) {
        const L = s.entry - s.dir * limit.x * risk0; let f = -1, stopped = false;
        for (let j = s.i + 1; j < c.length && j <= s.i + limit.M; j++) {
          if (s.dir === 1 ? c[j].low <= s.stop : c[j].high >= s.stop) { stopped = true; break; }
          if (s.dir === 1 ? c[j].low <= L : c[j].high >= L) { f = j; break; }
        }
        if (f < 0) {
          const pending = !stopped && c.length - 1 - s.i < limit.M;
          out.push({ key, name, tf, symbol, dir: s.dir, time: c[s.i].time, entry: L, stop: s.stop, rr, status: pending ? "running" : "unfilled", r: 0, outcome: pending ? "limit pending" : "limit not filled", tp1: false });
          busy = s.i + limit.M;
          continue;
        }
        if (s.dir === 1 ? c[f].low <= s.stop : c[f].high >= s.stop) { out.push({ key, name, tf, symbol, dir: s.dir, time: c[s.i].time, entry: L, stop: s.stop, rr, status: "closed", r: -1 - (2 * fee / 100) * L / Math.abs(L - s.stop), outcome: "sl", tp1: false }); busy = f; continue; }
        at = f; entry = L;
      }
      const res = simulateTrade(c, at, s.dir, entry, s.stop, rr, H, fee);
      if (!res) {
        // still running: mark to market
        const risk = Math.abs(entry - s.stop); let half = false;
        for (let j = at + 1; j < c.length; j++) if (s.dir === 1 ? c[j].high >= entry + rr[0] * risk : c[j].low <= entry - rr[0] * risk) { half = true; break; }
        const m = (s.dir * (c[c.length - 1].close - entry)) / risk;
        out.push({ key, name, tf, symbol, dir: s.dir, time: c[s.i].time, entry, stop: s.stop, rr, status: "running", r: half ? 0.5 * rr[0] + 0.5 * m : m, outcome: half ? "TP1 hit · running" : "running", tp1: half });
        busy = c.length;
        continue;
      }
      out.push({ key, name, tf, symbol, dir: s.dir, time: c[s.i].time, entry, stop: s.stop, rr, status: "closed", r: res.r, outcome: res.outcome, tp1: res.outcome === "tp2" || res.outcome === "tp1" });
      busy = at + res.bars;
    }
  };
  const from0 = Math.max(0, i0 - 5);
  if (inst === "crypto" && isSwingTf(tf)) {
    const sw = swingSignals(c, day, tf as SwingTf, from0).filter((x) => x.tier !== "weak");
    run("brk", `${TFL(tf)} trend breakout`, sw.map((x) => ({ i: x.i, dir: x.dir, entry: x.entry, stop: x.stop })), SWING_RR, SWING[tf as SwingTf].H, LIMIT_ENTRY[tf as SwingTf]);
    if (isRetestTf(tf)) run("rt", `${TFL(tf)} breakout retest`, retestSignals(c, day, tf, from0).map((x) => ({ i: x.i, dir: x.dir, entry: x.entry, stop: x.stop })), SWING_RR, RETEST[tf].H);
  }
  const htf = HTF_SEC[tf] === 86400 ? day : resample(c, HTF_SEC[tf]);
  for (const b of bookFor(tf, inst)) run(`book:${b.strat}`, `${TFL(tf)} ${b.name}`, bookSignals(c, day, htf, b, from0).map((x) => ({ i: x.i, dir: x.dir, entry: x.price, stop: x.stop })), b.rr, HOLD[tf]);
  if (inst === "crypto" && AI_STATS[tf]) {
    // one AI pick per bar (highest score)
    const best = new Map<number, ReturnType<typeof aiPicks>[number]>();
    for (const p of aiPicks(c, day, tf, from0)) { const cur = best.get(p.i); if (!cur || p.score > cur.score) best.set(p.i, p); }
    run("ai", `${TFL(tf)} AI pick`, [...best.values()].sort((a, b) => a.i - b.i).map((p) => ({ i: p.i, dir: p.dir, entry: p.entry, stop: p.stop })), [0.8, 4], HOLD[tf]);
  }
  return out;
}
