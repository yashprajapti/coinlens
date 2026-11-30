/**
 * analyze() on a small pool of Web Workers (browser) — falls back to the main thread on the server / in tests.
 * The engine is pure maths, so moving it off the UI thread removes the stutter while the scanner runs.
 */
import { analyze, type EngineContext, type Verdict } from "./engine";
import type { Candle } from "./market";
import { loadAiModels } from "./ai";

type Job = { resolve: (v: Verdict | null) => void; reject: (e: any) => void };
let pool: Worker[] | null = null, rr = 0, seq = 0, broken = false;
const jobs = new Map<number, Job>();

function getPool(): Worker[] | null {
  if (broken || typeof window === "undefined" || typeof Worker === "undefined") return null;
  if (pool) return pool;
  try {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    pool = Array.from({ length: n }, () => {
      const w = new Worker(new URL("./workers/engine.worker.ts", import.meta.url));
      w.onmessage = (e) => { const j = jobs.get(e.data.id); if (!j) return; jobs.delete(e.data.id); e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data.v ?? null); };
      w.onerror = () => { broken = true; };
      return w;
    });
    return pool;
  } catch { broken = true; return null; }
}

export function analyzeAsync(candles: Candle[], ctx: EngineContext): Promise<Verdict | null> {
  const p = getPool();
  if (!p) return (typeof window === "undefined" ? Promise.resolve() : loadAiModels().catch(() => {})).then(() => analyze(candles, ctx));
  return new Promise((resolve, reject) => {
    const id = ++seq;
    jobs.set(id, { resolve, reject });
    p[rr++ % p.length].postMessage({ id, candles, ctx });
  }).catch(() => loadAiModels().catch(() => {}).then(() => analyze(candles, ctx))) as Promise<Verdict | null>;
}
