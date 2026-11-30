/** Paid analyses (1 credit each) are remembered for the rest of the day so re-opening a coin is free. */
import type { Verdict } from "./engine";
import type { Timeframe } from "./coins";
import { getExchange } from "./market";

export interface CachedAnalysis { verdict: Verdict; at: number; symbol: string; tf: Timeframe }
const mem = new Map<string, CachedAnalysis>();
const day = () => new Date().toISOString().slice(0, 10);
const key = (uid: string, s: string, tf: string) => `coinlens:an:${uid}:${day()}:${getExchange()}:${s}:${tf}`;

export function getCached(uid: string, symbol: string, tf: Timeframe): CachedAnalysis | null {
  const k = key(uid, symbol, tf);
  if (mem.has(k)) return mem.get(k)!;
  try {
    const raw = sessionStorage.getItem(k);
    if (raw) { const v = JSON.parse(raw) as CachedAnalysis; mem.set(k, v); return v; }
  } catch {}
  return null;
}
export function setCached(uid: string, a: CachedAnalysis) {
  const k = key(uid, a.symbol, a.tf);
  mem.set(k, a);
  try {
    // strategies + calibration are small; keep the payload lean
    sessionStorage.setItem(k, JSON.stringify(a));
  } catch {}
}
export function analysedToday(uid: string): CachedAnalysis[] {
  return [...mem.values()].filter((a) => new Date(a.at).toISOString().slice(0, 10) === day());
}
