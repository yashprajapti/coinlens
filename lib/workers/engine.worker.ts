/// <reference lib="webworker" />
/** Runs the CoinLens engine off the main thread so clicks and scrolling stay smooth while coins are analysed. */
import { analyze, type EngineContext } from "../engine";
import { loadAiModels } from "../ai";

const ready = loadAiModels();

self.onmessage = async (e: MessageEvent<{ id: number; candles: any[]; ctx: EngineContext }>) => {
  const { id, candles, ctx } = e.data;
  await ready.catch(() => {});
  try {
    const v = analyze(candles, ctx);
    (self as any).postMessage({ id, v });
  } catch (err: any) {
    (self as any).postMessage({ id, error: String(err?.message || err) });
  }
};
export {};
