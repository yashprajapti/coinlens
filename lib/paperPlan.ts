/**
 * Paper-trade plan execution — the exact rules the engine was tested with:
 *   stop first (it always sits before liquidation) → TP1: bank 50%, move stop to entry → TP2: close the rest.
 * Works on live ticks AND replays real 1-minute candles for the time the app was closed, so a wick that hit
 * the stop or TP1 while you were away is not missed (and a gap past the stop never shows up as a liquidation).
 */
import type { Trade } from "./store";
import type { Candle } from "./market";

export type PlanEvent = { kind: "tp1"; price: number; at: number } | { kind: "close"; price: number; reason: string; at: number };

export const liqPrice = (t: Pick<Trade, "side" | "entry" | "leverage">) => (t.side === "LONG" ? t.entry * (1 - 0.95 / t.leverage) : t.entry * (1 + 0.95 / t.leverage));

/** what one price observation (tick or candle) does to the trade. Within one candle the worst case is assumed. */
export function step(t: Trade, lo: number, hi: number, at: number, tp1Hit: boolean, stopNow: number | null | undefined): PlanEvent[] {
  const long = t.side === "LONG";
  const ev: PlanEvent[] = [];
  const liq = liqPrice(t);
  const adverse = long ? lo : hi, favour = long ? hi : lo;
  // 1. stop (always before liquidation when one is set)
  if (stopNow && (long ? adverse <= stopNow : adverse >= stopNow)) return [{ kind: "close", price: stopNow, reason: tp1Hit ? "Stopped at entry after TP1" : "Stop-loss hit", at }];
  // 2. no stop → liquidation
  if (!stopNow && (long ? adverse <= liq : adverse >= liq)) return [{ kind: "close", price: liq, reason: "Liquidated (no stop-loss)", at }];
  // 3. TP1 → bank half, stop to entry
  if (!tp1Hit && t.tp1 && (long ? favour >= t.tp1 : favour <= t.tp1)) { ev.push({ kind: "tp1", price: t.tp1, at }); tp1Hit = true; }
  // 4. TP2 → close the rest (if there's no TP1 in the plan, TP2 closes everything)
  if (t.tp2 && (long ? favour >= t.tp2 : favour <= t.tp2) && (tp1Hit || !t.tp1) && !(ev.length && t.tp1 && t.tp1 === t.tp2)) ev.push({ kind: "close", price: t.tp2, reason: "Take-profit hit", at });
  return ev;
}

/** replay candles (oldest first) after `from` (ms) and return the events in order */
export function replay(t: Trade, candles: Candle[], fromMs: number): { events: PlanEvent[]; last: number } {
  let tp1Hit = !!t.tp1Hit, stop = t.stop ?? null, last = fromMs;
  const out: PlanEvent[] = [];
  for (const k of candles) {
    const at = k.time * 1000;
    if (at + 60_000 <= fromMs) continue;
    const ev = step(t, k.low, k.high, at, tp1Hit, stop);
    last = at + 60_000;
    for (const e of ev) {
      out.push(e);
      if (e.kind === "tp1") { tp1Hit = true; stop = t.entry; }
      if (e.kind === "close") return { events: out, last };
    }
  }
  return { events: out, last };
}
