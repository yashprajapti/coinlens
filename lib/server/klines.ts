/** Server-side Binance klines (closed candles only), with mirror fallback. */
import type { Candle } from "../market";

const HOSTS = ["https://data-api.binance.vision", "https://api.binance.com", "https://api1.binance.com", "https://api4.binance.com"];
const SEC: Record<string, number> = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };

export async function binance<T>(path: string): Promise<T> {
  let last: any;
  for (const h of HOSTS) {
    try {
      const r = await fetch(h + path, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (r.ok) return (await r.json()) as T;
      last = new Error(`${h} ${r.status}`);
    } catch (e) { last = e; }
  }
  throw last ?? new Error("binance unreachable");
}

export async function closedKlines(pair: string, tf: string, limit: number): Promise<Candle[]> {
  // test hook: replay local candle files instead of Binance (never set in production)
  if (process.env.KLINES_MOCK_DIR) {
    const fs = await import("fs");
    const all: Candle[] = JSON.parse(fs.readFileSync(`${process.env.KLINES_MOCK_DIR}/${pair.replace(/USDT$/, "")}_${tf}.json`, "utf8"));
    const cut = Number(process.env.KLINES_MOCK_UNTIL || 0);
    const c = cut ? all.filter((k) => k.time + SEC[tf] <= cut) : all;
    return c.slice(-limit);
  }
  const raw = await binance<any[]>(`/api/v3/klines?symbol=${pair}&interval=${tf}&limit=${limit}`);
  const c = raw.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
  const now = Date.now() / 1000;
  return c.length && c[c.length - 1].time + SEC[tf] > now ? c.slice(0, -1) : c;
}

export async function lastPrices(pairs: string[]): Promise<Record<string, number>> {
  if (!pairs.length) return {};
  if (process.env.KLINES_MOCK_DIR) { const o: Record<string, number> = {}; for (const p of pairs) { const c = await closedKlines(p, "1h", 1).catch(() => []); if (c[0]) o[p] = c[0].close; } return o; }
  try {
    const raw = await binance<{ symbol: string; price: string }[]>(`/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(pairs))}`);
    return Object.fromEntries(raw.map((x) => [x.symbol, +x.price]));
  } catch {
    const all = await binance<{ symbol: string; price: string }[]>(`/api/v3/ticker/price`);
    const want = new Set(pairs);
    return Object.fromEntries(all.filter((x) => want.has(x.symbol)).map((x) => [x.symbol, +x.price]));
  }
}
