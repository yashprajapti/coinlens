"use client";
/**
 * Chart-screenshot reader (runs in the browser, no API key needed):
 *  1. OCR (tesseract.js) reads the pair + timeframe printed on the broker chart
 *  2. pixel analysis estimates what the candles show (green/red balance, price path, momentum)
 * The detected pair/timeframe is then analysed live by the CoinLens engine.
 */
import { COINS, type Timeframe } from "./coins";

export interface ChartRead {
  symbol: string | null;
  tf: Timeframe | null;
  text: string;
  pixels: { green: number; red: number; recentGreen: number; slope: number; last: "up" | "down" | "flat"; volatility: number } | null;
}

const TF_MAP: [RegExp, Timeframe][] = [
  [/\b(5\s?m|5\s?min|m5)\b/i, "5m"],
  [/\b(15\s?m|15\s?min|m15)\b/i, "15m"],
  [/\b(1\s?h|60\s?m?|1\s?hour|h1)\b/i, "1h"],
  [/\b(4\s?h|240|h4)\b/i, "4h"],
  [/\b(1\s?d|d1|1\s?day|daily|D)\b/, "1d"],
];

export function detectPair(text: string, extra: string[] = []): string | null {
  const T = text.toUpperCase().replace(/[^A-Z0-9/\-\s.]/g, " ");
  // explicit pairs first: BTCUSDT, BTC/USDT, BTCUSD, BTC-PERP, ETHUSD.P
  const pair = T.match(/\b([A-Z0-9]{2,10})\s?[/\-]?\s?(USDT|USDC|USD|PERP|INR)\b/);
  const known = new Set([...COINS.map((c) => c.symbol), ...extra]);
  if (pair && known.has(pair[1])) return pair[1];
  if (pair && /^[A-Z]{2,8}$/.test(pair[1])) return pair[1];
  for (const c of COINS) {
    if (new RegExp(`\\b${c.symbol}\\b`).test(T)) return c.symbol;
    if (c.aliases.some((a) => a.length > 3 && T.includes(a.toUpperCase()))) return c.symbol;
  }
  return null;
}
export function detectTf(text: string): Timeframe | null {
  for (const [re, tf] of TF_MAP) if (re.test(text)) return tf;
  return null;
}

/** Finds candle-coloured pixels and summarises the visible price action */
async function pixelRead(file: Blob): Promise<ChartRead["pixels"]> {
  const bmp = await createImageBitmap(file);
  const W = 360, H = Math.max(120, Math.round((bmp.height / bmp.width) * W));
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const cols: { g: number; r: number; ySum: number; n: number }[] = Array.from({ length: W }, () => ({ g: 0, r: 0, ySum: 0, n: 0 }));
  for (let y = Math.floor(H * 0.12); y < H * 0.85; y++) {
    for (let x = 0; x < W * 0.9; x++) {
      const i = (y * W + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
      const isG = G > 110 && G > R * 1.35 && G > B * 1.05;
      const isR = R > 140 && R > G * 1.6 && R > B * 1.3;
      if (isG || isR) {
        const c = cols[x];
        if (isG) c.g++; else c.r++;
        c.ySum += y; c.n++;
      }
    }
  }
  const used = cols.map((c, x) => ({ ...c, x })).filter((c) => c.n > 2);
  if (used.length < 20) return null;
  const green = used.reduce((a, c) => a + c.g, 0), red = used.reduce((a, c) => a + c.r, 0);
  const recent = used.slice(Math.floor(used.length * 0.7));
  const rg = recent.reduce((a, c) => a + c.g, 0), rr = recent.reduce((a, c) => a + c.r, 0);
  // price path: mean y per column (screen y grows downward → negate)
  const pts = used.map((c) => ({ x: c.x, y: -(c.ySum / c.n) }));
  const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / (pts.reduce((a, p) => a + (p.x - mx) ** 2, 0) || 1);
  const tail = pts.slice(Math.floor(n * 0.75));
  const tm = tail.reduce((a, p) => a + p.x, 0) / tail.length, ty = tail.reduce((a, p) => a + p.y, 0) / tail.length;
  const tslope = tail.reduce((a, p) => a + (p.x - tm) * (p.y - ty), 0) / (tail.reduce((a, p) => a + (p.x - tm) ** 2, 0) || 1);
  const vol = Math.sqrt(pts.reduce((a, p, i) => (i ? a + (p.y - pts[i - 1].y) ** 2 : a), 0) / n) / H;
  return { green: green / (green + red), red: red / (green + red), recentGreen: rg / (rg + rr || 1), slope, last: tslope > 0.08 ? "up" : tslope < -0.08 ? "down" : "flat", volatility: vol };
}

export async function readChart(file: File, knownTickers: string[] = [], onProgress?: (p: number) => void): Promise<ChartRead> {
  let text = "";
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, { workerPath: "/tesseract/worker.min.js", corePath: "/tesseract", workerBlobURL: false, logger: (m: any) => m.status === "recognizing text" && onProgress?.(m.progress), errorHandler: () => {} });
    // the pair and timeframe are almost always in the top strip of a chart screenshot
    const bmp = await createImageBitmap(file);
    const top = document.createElement("canvas");
    top.width = bmp.width; top.height = Math.max(60, Math.round(bmp.height * 0.18));
    const tctx = top.getContext("2d")!;
    tctx.drawImage(bmp, 0, 0);
    const a = await worker.recognize(top);
    text = a.data.text;
    if (!detectPair(text, knownTickers)) text += "\n" + (await worker.recognize(file)).data.text;
    await worker.terminate();
  } catch (e) {
    console.warn("[vision] OCR unavailable", e);
  }
  let pixels: ChartRead["pixels"] = null;
  try { pixels = await pixelRead(file); } catch {}
  return { symbol: detectPair(text, knownTickers), tf: detectTf(text), text: text.slice(0, 600), pixels };
}

export function describePixels(p: NonNullable<ChartRead["pixels"]>) {
  const bias = p.recentGreen > 0.6 ? "buyers in control" : p.recentGreen < 0.4 ? "sellers in control" : "a balanced fight";
  return `recent candles are **${Math.round(p.recentGreen * 100)}% green** (${bias}); the visible price path is **${p.slope > 0.05 ? "rising" : p.slope < -0.05 ? "falling" : "sideways"}** overall and **${p.last === "up" ? "pushing up" : p.last === "down" ? "rolling over" : "flattening"}** at the right edge`;
}

export const fileToDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
