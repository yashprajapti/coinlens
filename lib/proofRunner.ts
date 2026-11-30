"use client";
/** Runs the live forward test across many coins and timeframes with a small worker pool. */
import { getAllTickers, getCandles, isDemoSeries, type Candle } from "./market";
import { instOf } from "./strategies";
import type { ProofTrade } from "./proof";

const SEC: Record<string, number> = { "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200, "1d": 86400 };
export const PROOF_TFS = ["1h", "2h", "4h", "6h", "12h", "1d"] as const;
const closed = (c: Candle[], sec: number) => (c.length > 1 && c[c.length - 1].time + sec > Date.now() / 1000 + 1 ? c.slice(0, -1) : c);

export async function topSymbols(n: number): Promise<string[]> {
  const all = await getAllTickers();
  const skip = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDP|EUR|AEUR|USD1|PYUSD|XUSD|BFUSD|USDE)$/;
  const syms = all.filter((t) => !skip.test(t.symbol)).sort((a, b) => b.volumeQuote - a.volumeQuote).map((t) => t.symbol);
  const out = syms.slice(0, n);
  if (!out.includes("PAXG")) out.push("PAXG");
  return out;
}

export async function runProof(symbols: string[], onProgress: (done: number, total: number, trades: ProofTrade[]) => void, signal?: { cancelled: boolean }) {
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  const workers = Array.from({ length: n }, () => new Worker(new URL("./workers/proof.worker.ts", import.meta.url)));
  let seq = 0; const pend = new Map<number, (t: ProofTrade[]) => void>();
  workers.forEach((w) => (w.onmessage = (e) => { const f = pend.get(e.data.id); pend.delete(e.data.id); f?.(e.data.trades ?? []); }));
  const call = (w: Worker, msg: any) => new Promise<ProofTrade[]>((res) => { const id = ++seq; pend.set(id, res); w.postMessage({ id, ...msg }); });
  const jobs = symbols.flatMap((s) => PROOF_TFS.map((tf) => ({ s, tf })));
  const all: ProofTrade[] = []; let done = 0; const days = new Map<string, Candle[]>();
  let k = 0;
  await Promise.all(workers.map(async (w) => {
    while (k < jobs.length && !signal?.cancelled) {
      const { s, tf } = jobs[k++];
      try {
        let day = days.get(s);
        if (!day) { day = closed(await getCandles(s, "1d", 400), 86400); days.set(s, day); }
        const c = tf === "1d" ? day : closed(await getCandles(s, tf as any, 1000), SEC[tf]);
        if (isDemoSeries(c) || isDemoSeries(day)) throw new Error("no live data");
        all.push(...(await call(w, { symbol: s, c, day, tf, inst: instOf(s) })));
      } catch {}
      done++; onProgress(done, jobs.length, all);
    }
  }));
  workers.forEach((w) => w.terminate());
  return all;
}
