/** Glue: gathers every lane's inputs (candles, higher timeframe, flow, news, macro) and runs the engine. */
import { COINS, TIMEFRAMES, type Timeframe } from "./coins";
import { analyzeCore, modeForTf, type EngineContext, type Verdict } from "./engine";
import { analyzeAsync } from "./analyzeAsync";
import { instOf } from "./strategies";
import { allowDemo, getCandles, getFearGreed, getFlow, getGlobal, getTickers, isDemoSeries, type Candle } from "./market";
import { getNews, predictFor, type NewsItem } from "./news";

const HTF: Record<Timeframe, Timeframe | null> = { "5m": "15m", "15m": "1h", "30m": "4h", "1h": "4h", "2h": "1d", "4h": "1d", "6h": "1d", "12h": "1d", "1d": null };

/** weekly candles from daily ones (for the 1D chart's higher timeframe) */
function weekly(d: Candle[]): Candle[] {
  const out: Candle[] = [];
  const W = 7 * 86400, OFF = 4 * 86400; // weeks start Monday
  d.forEach((k) => {
    const b = Math.floor((k.time - OFF) / W) * W + OFF;
    const cur = out[out.length - 1];
    if (!cur || cur.time !== b) out.push({ ...k, time: b });
    else { cur.high = Math.max(cur.high, k.high); cur.low = Math.min(cur.low, k.low); cur.close = k.close; cur.volume += k.volume; }
  });
  return out;
}

let macroMemo: { at: number; v: NonNullable<EngineContext["macro"]> & { btcScore: number } } | null = null;
export async function getMacro() {
  if (macroMemo && Date.now() - macroMemo.at < 90_000) return macroMemo.v;
  const [fng, tick, glob, btc] = await Promise.all([getFearGreed(), getTickers(), getGlobal(), getCandles("BTC", "4h")]);
  const ts = Object.values(tick);
  const breadth = ts.filter((t) => t.change24h > 0).length / (ts.length || 1);
  const b = analyzeCore(btc);
  const v = { fng: fng.value, breadth, marketChange: glob.marketCapChange24h, btcTrend: b ? b.score * 1.6 : 0, btcScore: b?.score ?? 0 };
  macroMemo = { at: Date.now(), v };
  return v;
}

export interface Analysis { symbol: string; tf: Timeframe; candles: Candle[]; htf: Candle[] | null; day: Candle[] | null; h1: Candle[] | null; h4: Candle[] | null; verdict: Verdict | null; news: NewsItem[]; at: number }

/** drop the still-forming last candle */
const closedOnly = (c: Candle[] | null, sec: number) => (c && c.length > 1 && c[c.length - 1].time + sec > Date.now() / 1000 + 1 ? c.slice(0, -1) : c);

export async function runAnalysis(symbol: string, tf: Timeframe, opts: { candles?: Candle[]; light?: boolean } = {}): Promise<Analysis> {
  const htfTf = HTF[tf];
  const scalp = tf === "5m" || tf === "15m";
  const [candles, htf, flow, news, macro, dayRaw, h1Raw, h4Raw] = await Promise.all([
    opts.candles ? Promise.resolve(opts.candles) : getCandles(symbol, tf),
    htfTf ? getCandles(symbol, htfTf, 500).catch(() => null) : Promise.resolve(null),
    opts.light ? Promise.resolve(null) : getFlow(symbol).catch(() => null),
    getNews().catch(() => ({ items: [] as NewsItem[], source: "demo" as const })),
    getMacro().catch(() => null),
    tf === "1d" ? Promise.resolve(null) : getCandles(symbol, "1d", 400).catch(() => null),
    scalp ? getCandles(symbol, "1h", 1000).catch(() => null) : Promise.resolve(null),
    scalp ? getCandles(symbol, "4h", 1000).catch(() => null) : Promise.resolve(null),
  ]);
  if (!allowDemo() && (isDemoSeries(candles) || isDemoSeries(dayRaw as Candle[] | null))) throw new Error("Live market data is unreachable right now, so CoinLens is not analysing — it never gives setups on sample data. Check your connection and retry.");
  const pred = predictFor(symbol, news.items);
  const htfC0 = htf ?? (tf === "1d" ? weekly(candles) : null);
  // The engine only reads CLOSED candles. The live (still-forming) candle can print a fake breakout
  // that reverses before the close — that was the #1 cause of "went up 20 points, then stopped out".
  const now = Date.now() / 1000;
  const tfSec = (TIMEFRAMES.find((t) => t.id === tf)?.ms ?? 3600e3) / 1000;
  const closed = candles.length > 1 && candles[candles.length - 1].time + tfSec > now + 1 ? candles.slice(0, -1) : candles;
  const htfC = htfC0 && htfC0.length > 1 ? (() => { const hs = htfC0[1].time - htfC0[0].time; return htfC0[htfC0.length - 1].time + hs > now + 1 ? htfC0.slice(0, -1) : htfC0; })() : htfC0;
  const h1 = closedOnly(h1Raw as Candle[] | null, 3600);
  const h4 = closedOnly(h4Raw as Candle[] | null, 4 * 3600);
  const day = tf === "1d" ? null : closedOnly(dayRaw as Candle[] | null, 86400);
  const verdict = await analyzeAsync(closed, {
    tf, day, h1, h4, inst: instOf(symbol),
    htf: htfC,
    mode: modeForTf(tf),
    flow,
    news: { score: pred.score, count: pred.count, headline: pred.headline },
    macro: macro ? { ...macro, isBTC: symbol === "BTC" } : null,
  });
  if (verdict) guardLive(verdict, candles[candles.length - 1]?.close ?? verdict.price, closed.length < candles.length);
  return { symbol, tf, candles, htf: htfC, day, h1, h4, verdict, news: news.items.filter((n) => n.coins.includes(symbol)), at: Date.now() };
}

/**
 * Live guard: the setup is priced at the last candle CLOSE. If the live price has already run away
 * (more than 0.35R in the trade direction) or come back through the stop, the trade is no longer valid —
 * don't chase it.
 */
function guardLive(v: Verdict, live: number, hadForming: boolean) {
  const L = v.levels;
  v.price = live;
  if (!L || v.action === "WAIT" || !hadForming || L.limit) return; // a pending limit order is supposed to sit away from price
  const dir = v.action === "LONG" ? 1 : -1;
  const risk = Math.abs(L.entry - L.stop);
  const moved = (dir * (live - L.entry)) / risk;
  if (moved > 0.35 || dir * (live - L.stop) <= 0) {
    const reason = moved > 0.35
      ? `The ${v.action.toLowerCase()} setup triggered at the candle close (${L.entry.toPrecision(6)}), but price has already run ${moved.toFixed(1)}R away — chasing it ruins the risk:reward. Wait for a retest of the entry zone.`
      : `The ${v.action.toLowerCase()} setup was invalidated — price is back through the stop (${L.stop.toPrecision(6)}).`;
    v.reasons = [reason, ...v.reasons].slice(0, 5);
    v.invalidation = moved > 0.35 ? `Re-entry only on a pullback into ${Math.min(...L.entryZone).toPrecision(6)} – ${Math.max(...L.entryZone).toPrecision(6)} before the next candle closes.` : v.invalidation;
    v.action = "WAIT";
    v.levels = null;
    v.confidence = Math.min(v.confidence, 55);
  }
}

/** Scan many coins with limited concurrency */
export async function scan(symbols: string[], tf: Timeframe, onResult: (a: Analysis) => void, concurrency = 4) {
  const queue = [...symbols];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (queue.length) {
        const s = queue.shift()!;
        try {
          onResult(await runAnalysis(s, tf, { light: true }));
        } catch {}
      }
    })
  );
}

export const ALL_SYMBOLS = COINS.map((c) => c.symbol);
