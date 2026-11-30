/**
 * Market data layer.
 * Live sources (called from the browser, all free & keyless):
 *   • Binance public market data  — candles, 24h tickers, live WebSocket prices
 *   • Binance USDⓈ-M futures       — funding rate & open interest (order-flow lane)
 *   • CoinGecko                    — market caps, logos, global market stats
 *   • alternative.me               — Crypto Fear & Greed Index
 * If a source is unreachable (offline, blocked network, rate limit) the app switches to a
 * deterministic simulated feed so every screen keeps working, and shows a DEMO badge.
 */
import { COINS, getCoin, registerCoin, resolveCoin, TIMEFRAMES, type Timeframe } from "./coins";
import { hashStr, mulberry32 } from "./utils";

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface Ticker { symbol: string; price: number; change24h: number; high24h: number; low24h: number; volumeQuote: number; open24h: number }
export interface Flow { fundingRate: number | null; oiChangePct: number | null; oiUsd: number | null; source: "live" | "demo" }
export interface GlobalStats { totalMarketCap: number; marketCapChange24h: number; btcDominance: number; ethDominance: number; volume24h: number; source: "live" | "demo" }
export interface FearGreed { value: number; label: string; history: { time: number; value: number }[]; source: "live" | "demo" }
export interface CoinMeta { image?: string; marketCap?: number; rank?: number; circulating?: number }

const SPOT = ["https://data-api.binance.vision", "https://api.binance.com"];
const FUT = "https://fapi.binance.com";
const GECKO = "https://api.coingecko.com/api/v3";

/* ----------------------------------------------------------------------------- */
/* Source status — lets the UI show LIVE / DEMO                                    */
/* ----------------------------------------------------------------------------- */
type Status = "live" | "demo" | "unknown";
let status: Status = "unknown";
const listeners = new Set<(s: Status) => void>();
export const getStatus = () => status;
export function onStatus(fn: (s: Status) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function setStatus(s: Status) {
  if (s === status) return;
  status = s;
  listeners.forEach((f) => f(s));
}

async function getJSON<T>(url: string, ms = 7000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

async function spot<T>(path: string): Promise<T> {
  let err: unknown;
  for (const base of SPOT) {
    try {
      return await getJSON<T>(base + path);
    } catch (e) {
      err = e;
    }
  }
  throw err;
}

const cache = new Map<string, { at: number; v: any }>();
async function cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.v;
  const v = await fn();
  cache.set(key, { at: Date.now(), v });
  return v;
}

/* ----------------------------------------------------------------------------- */
/* Simulated feed (deterministic per coin + timeframe)                             */
/* ----------------------------------------------------------------------------- */
const VOL: Record<string, number> = { BTC: 0.55, ETH: 0.7, BNB: 0.6, XRP: 0.9, DOGE: 1.1, SHIB: 1.2, PEPE: 1.5 };

export function demoCandles(symbol: string, tf: Timeframe, limit = 500): Candle[] {
  const coin = getCoin(symbol) || COINS[0];
  const step = TIMEFRAMES.find((t) => t.id === tf)!.ms;
  const now = Math.floor(Date.now() / step) * step;
  const r = mulberry32(hashStr(symbol + tf) >>> 0);
  const annualVol = VOL[symbol] ?? 0.95;
  const perBar = annualVol * Math.sqrt(step / (365 * 24 * 3600e3));
  // build backwards from the reference price so the latest candle lands near it
  const closes: number[] = new Array(limit);
  let p = coin.basePrice * (0.97 + r() * 0.06);
  let drift = 0;
  for (let i = limit - 1; i >= 0; i--) {
    if (i % Math.floor(40 + r() * 60) === 0) drift = (r() - 0.5) * perBar * 0.9; // regime change
    closes[i] = p;
    const z = (r() + r() + r() - 1.5) * 1.6;
    p = p / Math.exp(drift + z * perBar);
  }
  const out: Candle[] = [];
  let prev = closes[0] * (1 + (r() - 0.5) * perBar);
  for (let i = 0; i < limit; i++) {
    const c = closes[i];
    const o = prev;
    const wick = Math.abs(c - o) + c * perBar * (0.3 + r() * 0.9);
    const h = Math.max(o, c) + wick * r() * 0.8;
    const l = Math.min(o, c) - wick * r() * 0.8;
    const move = Math.abs(c - o) / (o || 1) / (perBar || 1);
    const base = (coin.basePrice > 1000 ? 900 : coin.basePrice > 10 ? 40000 : 8e6) * (step / 3600e3);
    out.push({ time: (now - (limit - 1 - i) * step) / 1000, open: o, high: h, low: l, close: c, volume: base * (0.5 + r() + move * 0.7) });
    prev = c;
  }
  return out;
}

function demoTicker(symbol: string): Ticker {
  const c = demoCandles(symbol, "1h", 48);
  const last24 = c.slice(-24);
  const open = last24[0].open;
  const price = c[c.length - 1].close;
  return {
    symbol,
    price,
    open24h: open,
    change24h: ((price - open) / open) * 100,
    high24h: Math.max(...last24.map((x) => x.high)),
    low24h: Math.min(...last24.map((x) => x.low)),
    volumeQuote: last24.reduce((s, x) => s + x.volume * x.close, 0),
  };
}

/* ----------------------------------------------------------------------------- */
/* Public API                                                                     */
/* ----------------------------------------------------------------------------- */
const TF_LIMIT: Record<Timeframe, number> = { "5m": 1000, "15m": 1000, "30m": 1000, "1h": 1000, "2h": 1000, "4h": 1000, "6h": 1000, "12h": 1000, "1d": 1000 };

/* ----------------------------------------------------------------------------- */
/* Exchange source: Binance spot (default) or Delta Exchange perpetuals            */
/* ----------------------------------------------------------------------------- */
export type Exchange = "binance" | "delta";
let exchange: Exchange = "binance";
const exListeners = new Set<(e: Exchange) => void>();
export const getExchange = () => exchange;
export function setExchange(e: Exchange) {
  if (e === exchange) return;
  exchange = e;
  cache.clear();
  exListeners.forEach((f) => f(e));
}
export function onExchange(fn: (e: Exchange) => void) {
  exListeners.add(fn);
  return () => { exListeners.delete(fn); };
}
/** Delta perpetual symbol for a coin (BTC → BTCUSD). PAXG trades as PAXGUSD where listed. */
export const deltaSymbol = (s: string) => `${s.toUpperCase()}USD`;
const num = (x: any) => (x === null || x === undefined || x === "" ? NaN : +x);

async function deltaCandles(symbol: string, tf: Timeframe, limit: number): Promise<Candle[]> {
  const step = TIMEFRAMES.find((t) => t.id === tf)!.ms / 1000;
  const end = Math.floor(Date.now() / 1000);
  const start = end - step * Math.min(limit, 2000);
  const j = await getJSON<any>(`/api/delta?kind=candles&symbol=${deltaSymbol(symbol)}&resolution=${tf}&start=${start}&end=${end}`, 9000);
  const rows: any[] = j?.result || [];
  const out = rows
    .map((r) => ({ time: num(r.time ?? r.t), open: num(r.open ?? r.o), high: num(r.high ?? r.h), low: num(r.low ?? r.l), close: num(r.close ?? r.c), volume: num(r.volume ?? r.v) || 0 }))
    .filter((k) => Number.isFinite(k.time) && Number.isFinite(k.close))
    .map((k) => ({ ...k, time: k.time > 1e12 ? Math.floor(k.time / 1000) : k.time }))
    .sort((a, b) => a.time - b.time);
  const dedup = out.filter((k, i) => i === 0 || k.time !== out[i - 1].time);
  if (dedup.length < 60) throw new Error("delta: not enough candles");
  return dedup.slice(-limit);
}

let deltaTickMemo: { at: number; v: Record<string, Ticker> } | null = null;
export async function getDeltaTickers(): Promise<Record<string, Ticker>> {
  if (deltaTickMemo && Date.now() - deltaTickMemo.at < 4000) return deltaTickMemo.v;
  const j = await getJSON<any>(`/api/delta?kind=tickers`, 8000);
  const out: Record<string, Ticker> = {};
  (j?.result || []).forEach((t: any) => {
    const sym = String(t.symbol || "");
    if (!/USD$/.test(sym) || t.contract_type && t.contract_type !== "perpetual_futures") return;
    const base = sym.replace(/USD$/, "");
    const price = num(t.mark_price) || num(t.close);
    const open = num(t.open);
    if (!(price > 0)) return;
    out[base] = { symbol: base, price, open24h: open || price, change24h: open ? ((price - open) / open) * 100 : 0, high24h: num(t.high) || price, low24h: num(t.low) || price, volumeQuote: num(t.turnover_usd) || num(t.turnover) || 0 };
  });
  if (!Object.keys(out).length) throw new Error("delta: no tickers");
  deltaTickMemo = { at: Date.now(), v: out };
  return out;
}

export async function getCandles(symbol: string, tf: Timeframe, limit = TF_LIMIT[tf]): Promise<Candle[]> {
  const coin = resolveCoin(symbol);
  if (!coin) return [];
  return cached(`k:${exchange}:${symbol}:${tf}:${limit}`, 20_000, async () => {
    if (exchange === "delta") {
      try {
        const d = await deltaCandles(symbol, tf, limit);
        setStatus("live");
        return d;
      } catch {
        /* symbol not on Delta or API unreachable → Binance below */
      }
    }
    try {
      const raw = await spot<any[]>(`/api/v3/klines?symbol=${coin.pair}&interval=${tf}&limit=${limit}`);
      setStatus("live");
      return raw.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {
      setStatus("demo");
      const d = demoCandles(symbol, tf, limit);
      (d as any).demo = true; // marked so the engine and paper trading never treat it as real
      return d;
    }
  });
}

/** true when the series is generated sample data (live feed unreachable) */
export const isDemoSeries = (c: Candle[] | null | undefined) => !!(c && (c as any).demo);
/** only real exchange data, never sample: used for allowing a demo fallback in development only */
export const allowDemo = () => process.env.NEXT_PUBLIC_ALLOW_DEMO === "1" || process.env.NODE_ENV !== "production";

/** real candles from `startMs` onward (Binance; throws instead of ever returning sample data) */
export async function getCandlesSince(symbol: string, tf: Timeframe | "1m", startMs: number, limit = 1000): Promise<Candle[]> {
  const coin = resolveCoin(symbol);
  if (!coin) throw new Error("unknown symbol");
  const raw = await spot<any[]>(`/api/v3/klines?symbol=${coin.pair}&interval=${tf}&startTime=${Math.floor(startMs)}&limit=${limit}`);
  return raw.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
}

async function binanceTickers(): Promise<Record<string, Ticker>> {
  const out: Record<string, Ticker> = {};
  try {
    const syms = encodeURIComponent(JSON.stringify(COINS.map((c) => c.pair)));
    const raw = await spot<any[]>(`/api/v3/ticker/24hr?symbols=${syms}`);
    raw.forEach((t) => {
      const coin = COINS.find((c) => c.pair === t.symbol);
      if (coin) out[coin.symbol] = { symbol: coin.symbol, price: +t.lastPrice, change24h: +t.priceChangePercent, high24h: +t.highPrice, low24h: +t.lowPrice, volumeQuote: +t.quoteVolume, open24h: +t.openPrice };
    });
  } catch {
    // one delisted pair makes the batched call fail — fall back to the full market list
    const all = await getAllTickers(true);
    all.forEach((t) => { if (COINS.some((c) => c.symbol === t.symbol)) out[t.symbol] = t; });
    if (!Object.keys(out).length) throw new Error("no tickers");
  }
  return out;
}

export async function getTickers(): Promise<Record<string, Ticker>> {
  return cached(`tickers:${exchange}`, exchange === "delta" ? 5_000 : 8_000, async () => {
    let out: Record<string, Ticker> = {};
    let live = false;
    try {
      out = await binanceTickers();
      live = true;
    } catch {}
    if (exchange === "delta") {
      try {
        const d = await getDeltaTickers();
        Object.entries(d).forEach(([s, t]) => { if (COINS.some((c) => c.symbol === s)) out[s] = t; });
        live = true;
      } catch {}
    }
    setStatus(live ? "live" : "demo");
    COINS.forEach((c) => { if (!out[c.symbol]) out[c.symbol] = demoTicker(c.symbol); });
    return out;
  });
}

export async function getFlow(symbol: string): Promise<Flow> {
  const coin = resolveCoin(symbol);
  return cached(`flow:${symbol}`, 60_000, async () => {
    try {
      const [prem, oi] = await Promise.all([
        getJSON<any>(`${FUT}/fapi/v1/premiumIndex?symbol=${coin!.pair}`, 5000),
        getJSON<any[]>(`${FUT}/futures/data/openInterestHist?symbol=${coin!.pair}&period=1h&limit=25`, 5000),
      ]);
      const first = +oi[0]?.sumOpenInterestValue, last = +oi[oi.length - 1]?.sumOpenInterestValue;
      return { fundingRate: +prem.lastFundingRate, oiChangePct: first ? ((last - first) / first) * 100 : null, oiUsd: last || null, source: "live" };
    } catch {
      const r = mulberry32(hashStr(symbol + new Date().toISOString().slice(0, 13)) >>> 0);
      return { fundingRate: (r() - 0.4) * 0.0004, oiChangePct: (r() - 0.45) * 12, oiUsd: (getCoin(symbol)?.basePrice ?? 1) * 1e5 * (50 + r() * 400), source: "demo" };
    }
  });
}

/** Futures positioning for one coin (Binance USDⓈ-M, public data) */
export interface Derivatives {
  price: number; funding: number | null; nextFunding: number | null; oiUsd: number | null; oiChange24h: number | null;
  longShort: number | null; topLongShort: number | null; takerBuySell: number | null; source: "live" | "demo";
}
export async function getDerivatives(symbol: string): Promise<Derivatives> {
  const coin = resolveCoin(symbol);
  return cached(`deriv:${symbol}`, 60_000, async () => {
    try {
      const p = coin!.pair;
      const [prem, oi, ls, top, taker] = await Promise.all([
        getJSON<any>(`${FUT}/fapi/v1/premiumIndex?symbol=${p}`, 6000),
        getJSON<any[]>(`${FUT}/futures/data/openInterestHist?symbol=${p}&period=1h&limit=25`, 6000),
        getJSON<any[]>(`${FUT}/futures/data/globalLongShortAccountRatio?symbol=${p}&period=1h&limit=1`, 6000).catch(() => []),
        getJSON<any[]>(`${FUT}/futures/data/topLongShortPositionRatio?symbol=${p}&period=1h&limit=1`, 6000).catch(() => []),
        getJSON<any[]>(`${FUT}/futures/data/takerlongshortRatio?symbol=${p}&period=1h&limit=24`, 6000).catch(() => []),
      ]);
      const first = +oi[0]?.sumOpenInterestValue, last = +oi[oi.length - 1]?.sumOpenInterestValue;
      const tb = taker.reduce((a: number, x: any) => a + +x.buyVol, 0), ts = taker.reduce((a: number, x: any) => a + +x.sellVol, 0);
      return { price: +prem.markPrice, funding: +prem.lastFundingRate, nextFunding: +prem.nextFundingTime || null, oiUsd: last || null, oiChange24h: first ? ((last - first) / first) * 100 : null, longShort: ls[0] ? +ls[0].longShortRatio : null, topLongShort: top[0] ? +top[0].longShortRatio : null, takerBuySell: ts ? tb / ts : null, source: "live" };
    } catch {
      const r = mulberry32(hashStr("d" + symbol + new Date().toISOString().slice(0, 13)) >>> 0);
      const price = getCoin(symbol)?.basePrice ?? 1;
      return { price, funding: (r() - 0.4) * 0.0004, nextFunding: Date.now() + 3 * 3.6e6, oiUsd: price * 1e5 * (50 + r() * 400), oiChange24h: (r() - 0.45) * 12, longShort: 0.7 + r() * 1.8, topLongShort: 0.8 + r() * 1.4, takerBuySell: 0.85 + r() * 0.3, source: "demo" };
    }
  });
}

export async function getGlobal(): Promise<GlobalStats> {
  return cached("global", 120_000, async () => {
    try {
      const g = (await getJSON<any>(`${GECKO}/global`)).data;
      return { totalMarketCap: g.total_market_cap.usd, marketCapChange24h: g.market_cap_change_percentage_24h_usd, btcDominance: g.market_cap_percentage.btc, ethDominance: g.market_cap_percentage.eth, volume24h: g.total_volume.usd, source: "live" };
    } catch {
      return { totalMarketCap: 2.41e12, marketCapChange24h: 1.18, btcDominance: 54.6, ethDominance: 16.8, volume24h: 8.9e10, source: "demo" };
    }
  });
}

export async function getFearGreed(): Promise<FearGreed> {
  return cached("fng", 300_000, async () => {
    try {
      const d = (await getJSON<any>("https://api.alternative.me/fng/?limit=30")).data as any[];
      return { value: +d[0].value, label: d[0].value_classification, history: d.map((x) => ({ time: +x.timestamp, value: +x.value })).reverse(), source: "live" };
    } catch {
      const c = demoCandles("BTC", "1d", 40);
      const hist = c.slice(-30).map((x, i, a) => {
        const back = a[Math.max(0, i - 7)].close;
        return { time: x.time, value: Math.round(Math.max(8, Math.min(92, 50 + ((x.close - back) / back) * 400))) };
      });
      const v = hist[hist.length - 1].value;
      return { value: v, label: fngLabel(v), history: hist, source: "demo" };
    }
  });
}

/** Every USDT spot pair on Binance (≈400 coins), sorted by 24h volume */
const EXCLUDE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDP|USDS|EUR|AEUR|EURI|GBP|WBTC|WBETH|BFUSD|XUSD|USD1|RLUSD|USDE)$|(UP|DOWN|BULL|BEAR)$/;
export async function getAllTickers(strict = false): Promise<Ticker[]> {
  return cached(strict ? "alltickers:s" : "alltickers", 30_000, async () => {
    try {
      const raw = await spot<any[]>(`/api/v3/ticker/24hr?type=MINI`);
      setStatus("live");
      const out: Ticker[] = [];
      raw.forEach((t) => {
        if (!t.symbol.endsWith("USDT")) return;
        const base = t.symbol.slice(0, -4);
        if (!base || EXCLUDE.test(base) || !(+t.quoteVolume > 0) || !(+t.lastPrice > 0)) return;
        const open = +t.openPrice, price = +t.lastPrice;
        registerCoin(base, price);
        out.push({ symbol: base, price, open24h: open, change24h: open ? ((price - open) / open) * 100 : 0, high24h: +t.highPrice, low24h: +t.lowPrice, volumeQuote: +t.quoteVolume });
      });
      return out.sort((a, b) => b.volumeQuote - a.volumeQuote);
    } catch (e) {
      if (strict) throw e;
      setStatus("demo");
      return COINS.map((c) => demoTicker(c.symbol)).sort((a, b) => b.volumeQuote - a.volumeQuote);
    }
  });
}

export const fngLabel = (v: number) => (v <= 24 ? "Extreme Fear" : v <= 44 ? "Fear" : v <= 55 ? "Neutral" : v <= 75 ? "Greed" : "Extreme Greed");

export async function getCoinMeta(): Promise<Record<string, CoinMeta>> {
  return cached("meta", 600_000, async () => {
    try {
      const ids = COINS.map((c) => c.gecko).join(",");
      const raw = await getJSON<any[]>(`${GECKO}/coins/markets?vs_currency=usd&ids=${ids}&per_page=100`);
      const out: Record<string, CoinMeta> = {};
      raw.forEach((m) => {
        const coin = COINS.find((c) => c.gecko === m.id);
        if (coin) out[coin.symbol] = { image: m.image, marketCap: m.market_cap, rank: m.market_cap_rank, circulating: m.circulating_supply };
      });
      return out;
    } catch {
      return Object.fromEntries(COINS.map((c, i) => [c.symbol, { rank: i + 1 }]));
    }
  });
}

/* ----------------------------------------------------------------------------- */
/* Live streams (Binance WebSocket)                                                */
/* ----------------------------------------------------------------------------- */
const WS = ["wss://data-stream.binance.vision/ws", "wss://stream.binance.com:9443/ws"];

/** Streams live candle updates; returns an unsubscribe function. Falls back to a simulated tick. */
export function streamCandles(symbol: string, tf: Timeframe, onCandle: (c: Candle) => void, seed?: Candle) {
  if (exchange === "delta") {
    // Delta: poll the latest candles through our API proxy
    let dead = false, fails = 0, stopFallback: (() => void) | null = null;
    const tick = async () => {
      if (dead) return;
      try {
        const step = TIMEFRAMES.find((t) => t.id === tf)!.ms / 1000;
        const end = Math.floor(Date.now() / 1000);
        const j = await getJSON<any>(`/api/delta?kind=candles&symbol=${deltaSymbol(symbol)}&resolution=${tf}&start=${end - step * 3}&end=${end}`, 6000);
        const rows = (j?.result || []).map((r: any) => ({ time: num(r.time), open: num(r.open), high: num(r.high), low: num(r.low), close: num(r.close), volume: num(r.volume) || 0 })).filter((k: Candle) => Number.isFinite(k.close)).sort((a: Candle, b: Candle) => a.time - b.time);
        if (rows.length) { fails = 0; onCandle(rows[rows.length - 1]); }
      } catch {
        if (++fails >= 3 && !stopFallback) { stopFallback = binanceStream(symbol, tf, onCandle, seed); return; }
      }
      if (!dead && !stopFallback) setTimeout(tick, 4000);
    };
    tick();
    return () => { dead = true; stopFallback?.(); };
  }
  return binanceStream(symbol, tf, onCandle, seed);
}

function binanceStream(symbol: string, tf: Timeframe, onCandle: (c: Candle) => void, seed?: Candle) {
  const coin = resolveCoin(symbol);
  let ws: WebSocket | null = null;
  let closed = false;
  let sim: ReturnType<typeof setInterval> | null = null;
  let attempt = 0;
  const startSim = () => {
    if (sim || !seed) return;
    let last = { ...seed };
    const r = mulberry32(hashStr(symbol) >>> 0);
    sim = setInterval(() => {
      const step = TIMEFRAMES.find((t) => t.id === tf)!.ms / 1000;
      const now = Math.floor(Date.now() / 1000 / step) * step;
      if (now > last.time) last = { time: now, open: last.close, high: last.close, low: last.close, close: last.close, volume: 0 };
      const c = last.close * (1 + (r() - 0.5) * 0.0012);
      last = { ...last, close: c, high: Math.max(last.high, c), low: Math.min(last.low, c), volume: last.volume + r() * 10 };
      onCandle(last);
    }, 2000);
  };
  const connect = () => {
    if (closed || !coin) return;
    if (attempt >= WS.length) return startSim();
    try {
      ws = new WebSocket(`${WS[attempt]}/${coin.pair.toLowerCase()}@kline_${tf}`);
      const timer = setTimeout(() => { if (ws && ws.readyState !== 1) { ws.close(); } }, 5000);
      ws.onopen = () => clearTimeout(timer);
      ws.onmessage = (e) => {
        const k = JSON.parse(e.data).k;
        if (k) onCandle({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
      };
      ws.onerror = () => ws?.close();
      ws.onclose = () => { if (!closed) { attempt++; connect(); } };
    } catch {
      attempt++;
      connect();
    }
  };
  connect();
  return () => {
    closed = true;
    ws?.close();
    if (sim) clearInterval(sim);
  };
}

/** All-market mini tickers (price every ~1s) */
export function streamPrices(onPrices: (p: Record<string, number>) => void) {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  const connect = () => {
    if (closed || attempt >= WS.length) return;
    try {
      ws = new WebSocket(`${WS[attempt]}/!miniTicker@arr`);
      ws.onmessage = (e) => {
        const arr = JSON.parse(e.data) as any[];
        const out: Record<string, number> = {};
        arr.forEach((t) => {
          const coin = COINS.find((c) => c.pair === t.s);
          if (coin) out[coin.symbol] = +t.c;
        });
        if (Object.keys(out).length) onPrices(out);
      };
      ws.onerror = () => ws?.close();
      ws.onclose = () => { if (!closed) { attempt++; setTimeout(connect, 1000); } };
    } catch {
      attempt++;
    }
  };
  connect();
  return () => { closed = true; ws?.close(); };
}
