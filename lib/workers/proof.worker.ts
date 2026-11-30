/// <reference lib="webworker" />
/** Forward-tests one coin × timeframe off the main thread (see lib/proof.ts). */
import { forwardTest } from "../proof";
import { loadAiModels } from "../ai";

const ready = loadAiModels();
self.onmessage = async (e: MessageEvent<{ id: number; symbol: string; c: any[]; day: any[]; tf: string; inst: "crypto" | "gold" }>) => {
  const { id, symbol, c, day, tf, inst } = e.data;
  await ready.catch(() => {});
  try { (self as any).postMessage({ id, trades: forwardTest(symbol, c, day, tf, inst) }); }
  catch (err: any) { (self as any).postMessage({ id, error: String(err?.message || err) }); }
};
export {};
