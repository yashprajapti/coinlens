"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bell, ExternalLink, Loader2, RefreshCw, Star } from "lucide-react";
import { findPatterns } from "@/lib/patterns";
import { adx, rsi } from "@/lib/indicators";
import type { SeriesMarker, Time } from "lightweight-charts";
import { CandleChart, type Overlays } from "@/components/terminal/CandleChart";
import { DerivativesPanel } from "@/components/terminal/Derivatives";
import { AllTfSetups } from "@/components/terminal/AllTfSetups";
import { AnalysePanel, LanesPanel, StrategyList, TrackCard, VerdictCard } from "@/components/terminal/Verdict";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Price } from "@/components/ui/Price";
import { toast } from "@/components/ui/Toast";
import { runAnalysis } from "@/lib/analysis";
import { resolveCoin, TIMEFRAMES, type Timeframe } from "@/lib/coins";
import { modeForTf, trackRecord, type TrackRecord, type Verdict } from "@/lib/engine";
import { getCached, setCached } from "@/lib/analysisCache";
import { getNews } from "@/lib/news";
import { useMeta, useTickers } from "@/lib/hooks";
import { getAllTickers, getCandles, streamCandles, type Candle, type Ticker } from "@/lib/market";
import type { NewsItem } from "@/lib/news";
import { useApp } from "@/lib/store";
import { cn, fmtPct, fmtPrice, fmtUsd, newId, timeAgo } from "@/lib/utils";

export default function Page() {
  return (
    <Suspense fallback={<div className="grid h-[60vh] place-items-center"><Loader2 className="animate-spin text-mint" /></div>}>
      <CoinPage />
    </Suspense>
  );
}

function CoinPage() {
  const { symbol: raw } = useParams<{ symbol: string }>();
  const sp = useSearchParams();
  const symbol = decodeURIComponent(raw || "BTC").toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "") || "BTC";
  const coin = resolveCoin(symbol);
  const { settings, watchlist, toggleWatch, logSetup, consume, remaining, user, updateSettings } = useApp();
  const qTf = sp.get("tf") as Timeframe | null;
  const [tf, setTf] = useState<Timeframe>(qTf && TIMEFRAMES.some((x) => x.id === qTf) ? qTf : settings.defaultTf || "4h");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [htf, setHtf] = useState<Candle[] | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [analysedAt, setAnalysedAt] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [tr, setTr] = useState<TrackRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [overlays, setOverlays] = useState<Overlays>({ ema: true, bb: false, levels: true, sr: true, volume: true });
  const [showPatterns, setShowPatterns] = useState(true);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertPx, setAlertPx] = useState("");
  const [extra, setExtra] = useState<Ticker | null>(null);
  const tickers = useTickers();
  const meta = useMeta();
  const candlesRef = useRef<Candle[]>([]);
  candlesRef.current = candles;
  const mode = modeForTf(tf);
  const autoRan = useRef(false);

  // chart data (free) — the AI verdict only runs when the user spends a credit
  const loadChart = useCallback(async () => {
    setLoading(true);
    setErr("");
    setTr(null);
    try {
      const c = await getCandles(symbol, tf);
      setCandles(c);
      if (c.length < 60) setErr(`Not enough history for ${symbol} on ${tf} yet.`);
      getNews().then((n) => setNews(n.items.filter((x) => x.coins.includes(symbol)))).catch(() => {});
    } catch {
      setErr("Couldn't load candles — check your connection.");
    } finally {
      setLoading(false);
    }
    const cached = user ? getCached(user.id, symbol, tf) : null;
    setVerdict(cached?.verdict ?? null);
    setAnalysedAt(cached?.at ?? null);
  }, [symbol, tf, user, settings.exchange]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadChart(); }, [loadChart]);

  const analyse = useCallback(async () => {
    if (running || !user) return;
    if (!consume("setups")) { toast("Out of credits for today", "Upgrade for unlimited AI analyses.", "error"); return; }
    setRunning(true);
    setTr(null);
    const t0 = Date.now();
    try {
      const a = await runAnalysis(symbol, tf, { candles: candlesRef.current.length >= 60 ? candlesRef.current : undefined });
      await new Promise((r) => setTimeout(r, Math.max(0, 2300 - (Date.now() - t0)))); // let the scan animation finish
      setHtf(a.htf);
      setNews(a.news);
      if (!a.verdict) throw new Error("Not enough candles to analyse.");
      setVerdict(a.verdict);
      setAnalysedAt(Date.now());
      setCached(user.id, { verdict: a.verdict, at: Date.now(), symbol, tf });
      setTimeout(() => {
        try { setTr(trackRecord(a.candles.slice(0, -1), { htf: a.htf, mode: modeForTf(tf), bars: 1000, tf: a.tf, day: a.day, h1: a.h1, h4: a.h4 })); } catch { setTr({ signals: 0, wins: 0, losses: 0, expired: 0, winRate: 0, avgR: 0, totalR: 0, samples: [] }); }
      }, 80);
    } catch (e: any) {
      toast("Analysis failed", e?.message || "Try again in a moment.", "error");
    } finally {
      setRunning(false);
    }
  }, [running, user, consume, symbol, tf]);

  // ?analyse=1 (from scanner / dashboard) starts the analysis once the chart is ready
  useEffect(() => {
    if (autoRan.current || loading || !candles.length || verdict) return;
    if (sp.get("analyse") === "1") { autoRan.current = true; analyse(); }
  }, [loading, candles.length, verdict, sp, analyse]);

  // live candles
  useEffect(() => {
    if (loading || !candlesRef.current.length) return;
    let alive = true;
    const stop = streamCandles(symbol, tf, (k) => {
      if (!alive) return;
      setCandles((prev) => {
        if (!prev.length) return prev;
        const last = prev[prev.length - 1];
        const step = prev.length > 1 ? prev[prev.length - 1].time - prev[prev.length - 2].time : 0;
        if (k.time === last.time) return [...prev.slice(0, -1), k];
        if (k.time > last.time && (!step || k.time - last.time === step)) return [...prev.slice(1), k];
        return prev;
      });
    }, candlesRef.current[candlesRef.current.length - 1]);
    return () => { alive = false; stop(); };
  }, [symbol, tf, loading, settings.exchange]); // eslint-disable-line react-hooks/exhaustive-deps

  // tickers for coins outside the core list
  useEffect(() => { if (coin && coin.sector === "Other") getAllTickers().then((all) => setExtra(all.find((t) => t.symbol === symbol) ?? null)).catch(() => {}); }, [coin, symbol]);

  const t = tickers[symbol] || extra;
  const livePrice = candles[candles.length - 1]?.close ?? t?.price;
  const patterns = useMemo(() => (showPatterns && candles.length > 30 ? findPatterns(candles, 100) : []), [candles.length, candles[candles.length - 2]?.time, showPatterns]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo<SeriesMarker<Time>[]>(
    () => [
      ...(tr?.samples || []).map((s) => ({ time: s.time as Time, position: (s.action === "LONG" ? "belowBar" : "aboveBar") as any, shape: (s.action === "LONG" ? "arrowUp" : "arrowDown") as any, color: s.outcome === "win" ? "#2FE39A" : s.outcome === "loss" ? "#FF4D6D" : "#8391A7", text: "" })),
      ...patterns.map((p) => ({ time: p.time as Time, position: (p.dir === 1 ? "belowBar" : "aboveBar") as any, shape: "circle" as any, color: p.dir === 1 ? "#5EC8FF" : "#F5B84A", text: ({ "Bullish engulfing": "E", "Bearish engulfing": "E", Hammer: "H", "Shooting star": "SS", "Morning star": "MS", "Evening star": "ES" } as Record<string, string>)[p.name] ?? "" })),
    ],
    [tr, patterns]
  );
  const rsiNow = useMemo(() => { const r = rsi(candles.map((c) => c.close)); return r[r.length - 1]; }, [candles]);
  const regimeNow = useMemo(() => { if (candles.length < 60) return "—"; const a = adx(candles).adx; const v = a[a.length - 1]; return v >= 25 ? "TRENDING" : v >= 18 ? "BUILDING" : "RANGING"; }, [candles.length, candles[candles.length - 2]?.time]); // eslint-disable-line react-hooks/exhaustive-deps
  const addAlert = () => {
    const price = parseFloat(alertPx);
    if (!(price > 0) || !livePrice) return toast("Enter a price", undefined, "error");
    const op = price >= livePrice ? "above" : "below";
    updateSettings({ alerts: [...(settings.alerts || []), { id: newId(), symbol, op, price, created: Date.now() }] });
    toast(`Alert set: ${symbol} ${op} $${fmtPrice(price)}`, settings.telegram?.token ? "You'll also get it on Telegram" : "Connect Telegram in Settings to get it on your phone");
    setAlertOpen(false);
    setAlertPx("");
  };
  const tfMeta = TIMEFRAMES.find((x) => x.id === tf)!;

  if (!coin) return <div className="card p-10 text-center text-mute">Unknown coin “{symbol}”. <Link href="/markets" className="text-mint">Back to markets</Link></div>;

  const trade = () => {
    if (!verdict || !livePrice) return;
    const L = verdict.levels;
    openTradeTicket({ symbol, side: verdict.action === "SHORT" ? "SHORT" : "LONG", entry: livePrice, stop: L?.stop, tp1: L?.tp1, tp2: L?.tp2, tp3: L?.tp3, tf, confidence: verdict.confidence, source: verdict.action === "WAIT" ? "manual" : "ai" });
  };
  const log = () => {
    if (!verdict) return;
    const s = logSetup(symbol, tf, verdict);
    if (s) toast("Setup tracked in your journal", `${verdict.action} ${symbol} ${tfMeta.label} — resolves automatically at TP or SL`);
  };

  return (
    <div className="space-y-5">
      {/* coin chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOGE", "PAXG"].map((c) => (
          <Link key={c} href={`/coin/${c}?tf=${tf}`} className={cn("rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition", c === symbol ? "bg-white text-void-950" : "bg-white/[0.04] text-white/80 hover:bg-white/10 hover:text-white")}>{c}</Link>
        ))}
        {!["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOGE", "PAXG"].includes(symbol) && <span className="rounded-lg bg-white px-3.5 py-1.5 text-[13px] font-semibold text-void-950">{symbol}</span>}
        <span className="ml-1 hidden text-[11px] text-mute sm:inline">⌘K to search 400+ coins</span>
      </div>
      {/* header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-4">
          <Link href="/markets" className="rounded-lg p-1.5 text-mute hover:bg-white/5 hover:text-white"><ArrowLeft size={18} /></Link>
          <CoinIcon symbol={symbol} image={meta[symbol]?.image} size={44} />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-white">{coin.name}</h1>
              <span className="chip font-mono">{settings.exchange === "delta" ? `${symbol}USD · Delta perp` : `${symbol}/USDT`}</span>
              <button onClick={() => toggleWatch(symbol)} className="rounded-md p-1 text-mute hover:text-hold" aria-label="Watchlist">
                <Star size={17} className={watchlist.includes(symbol) ? "fill-hold text-hold" : ""} />
              </button>
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <Price value={livePrice} className="font-mono text-2xl font-semibold text-white" />
              {t && <span className={cn("num font-mono text-sm", t.change24h >= 0 ? "text-bull" : "text-bear")}>{fmtPct(t.change24h)} 24h</span>}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4 [&>div:last-child>div:last-child]:text-hold">
          {[["24h high", t ? `$${fmtPrice(t.high24h)}` : "—"], ["24h low", t ? `$${fmtPrice(t.low24h)}` : "—"], ["RSI 14", Number.isFinite(rsiNow) ? rsiNow.toFixed(1) : "—"], ["Regime", regimeNow]].map(([a, b]) => (
            <div key={a}><div className="label text-[9px]">{a}</div><div className="num mt-0.5 font-mono text-white">{b}</div></div>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <div className="card p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl bg-white/[0.04] p-1">
                {TIMEFRAMES.map((x) => (
                  <button key={x.id} onClick={() => setTf(x.id)} className={cn("tab", tf === x.id && "tab-on")}>{x.label}</button>
                ))}
              </div>
              <span className="chip text-[10.5px] capitalize text-mute">{mode} mode</span>
              <div className="ml-auto flex flex-wrap gap-1">
                {(Object.keys(overlays) as (keyof Overlays)[]).map((k) => (
                  <button key={k} onClick={() => setOverlays((o) => ({ ...o, [k]: !o[k] }))} className={cn("chip uppercase", overlays[k] ? "border-mint/40 text-mint" : "text-mute")}>{k === "sr" ? "S/R" : k === "bb" ? "Bollinger" : k === "ema" ? "EMA 20·50·200" : k}</button>
                ))}
                <button onClick={() => setShowPatterns((x) => !x)} className={cn("chip uppercase", showPatterns ? "border-[#5EC8FF]/50 text-[#5EC8FF]" : "text-mute")}>Patterns{patterns.length ? ` · ${patterns.length}` : ""}</button>
                <div className="relative">
                  <button onClick={() => { setAlertOpen((o) => !o); setAlertPx(livePrice ? String(+livePrice.toPrecision(6)) : ""); }} className="chip border-hold/40 uppercase text-hold hover:bg-hold/10"><Bell size={11} /> Set alert</button>
                  {alertOpen && (
                    <div className="absolute right-0 top-8 z-30 w-60 rounded-xl border border-white/10 bg-void-850 p-3 shadow-2xl">
                      <div className="text-xs text-mute">Alert me when {symbol} reaches</div>
                      <input autoFocus value={alertPx} onChange={(e) => setAlertPx(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addAlert()} className="input mt-2 h-9 font-mono" inputMode="decimal" />
                      <button onClick={addAlert} className="btn-primary mt-2 h-9 w-full text-xs">Create alert</button>
                    </div>
                  )}
                </div>
                <button onClick={loadChart} className="chip text-mute hover:text-white" aria-label="Refresh"><RefreshCw size={12} /></button>
              </div>
            </div>
            <div className="relative">
              {loading && <div className="absolute inset-0 z-10 grid place-items-center bg-void-850/60 backdrop-blur-[2px]"><Loader2 className="animate-spin text-mint" /></div>}
              {running && <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden"><div className="absolute inset-x-0 h-24 animate-scan bg-gradient-to-b from-transparent via-mint/15 to-transparent" /></div>}
              {err && !loading && <div className="absolute inset-x-0 top-10 z-10 mx-auto w-fit rounded-lg bg-bear/15 px-3 py-1.5 text-xs text-bear">{err}</div>}
              <CandleChart candles={candles} verdict={verdict} overlays={overlays} markers={markers} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[10.5px] text-mute">
              <span><i className="mr-1 inline-block h-0.5 w-3 bg-mint align-middle" />EMA 20</span>
              <span><i className="mr-1 inline-block h-0.5 w-3 bg-hold align-middle" />EMA 50</span>
              <span><i className="mr-1 inline-block h-0.5 w-3 bg-iris align-middle" />EMA 200</span>
              {tr && <span>▲▼ past engine trades on this chart (green = profit, red = stopped)</span>}
              {showPatterns && patterns.length > 0 && <span>● patterns (blue bullish · amber bearish): E engulfing · H hammer · SS shooting star · MS/ES morning/evening star</span>}
            </div>
          </div>

          {verdict && (
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ["RSI 14", verdict.indicators.rsi.toFixed(1), verdict.indicators.rsi > 70 ? "Overbought" : verdict.indicators.rsi < 30 ? "Oversold" : "Neutral"],
                ["ADX", verdict.indicators.adx.toFixed(1), verdict.indicators.adx >= 25 ? "Trending" : "Ranging"],
                ["MACD hist", fmtPrice(verdict.indicators.macdHist), verdict.indicators.macdHist >= 0 ? "Bullish" : "Bearish"],
                ["VWAP (50)", fmtPrice(verdict.indicators.vwap), verdict.price > verdict.indicators.vwap ? "Price above" : "Price below"],
              ].map(([a, b, c]) => (
                <div key={a} className="card p-4">
                  <div className="label text-[9.5px]">{a}</div>
                  <div className="num mt-1 font-mono text-lg text-white">{b}</div>
                  <div className="text-xs text-mute">{c}</div>
                </div>
              ))}
            </div>
          )}

          {verdict && <StrategyList items={verdict.strategies} />}

          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-white">News about {symbol}</h3>
              <Link href="/news" className="text-xs text-mute hover:text-mint">News radar →</Link>
            </div>
            <div className="mt-3 divide-y divide-white/[0.05]">
              {news.slice(0, 6).map((n) => (
                <a key={n.id} href={n.link.startsWith("http") ? n.link : undefined} target="_blank" rel="noreferrer" className="flex items-start gap-3 py-3">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.sentiment > 0.12 ? "bg-bull" : n.sentiment < -0.12 ? "bg-bear" : "bg-mute")} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm leading-snug text-white/90 hover:text-white">{n.title}</div>
                    <div className="mt-1 text-[11px] text-mute">{n.source} · {timeAgo(n.published)} · sentiment {n.sentiment >= 0 ? "+" : ""}{n.sentiment.toFixed(2)}</div>
                  </div>
                  {n.link.startsWith("http") && <ExternalLink size={13} className="mt-1 shrink-0 text-mute" />}
                </a>
              ))}
              {!news.length && <p className="py-4 text-sm text-mute">No headlines mention {symbol} in the last few days — the news lane stays neutral.</p>}
            </div>
          </div>
        </div>

        <div className="space-y-5">
          {verdict && !running ? (
            <>
              <VerdictCard v={verdict} symbol={symbol} tfLabel={tfMeta.label} onTrade={trade} onLog={log} />
              <div className="flex items-center justify-between px-1 text-[11px] text-mute">
                <span>Analysed {analysedAt ? timeAgo(analysedAt) : "just now"}</span>
                <button onClick={analyse} className="flex items-center gap-1 hover:text-mint"><RefreshCw size={11} /> Re-analyse · 1 credit ({Number.isFinite(remaining("setups")) ? remaining("setups") : "∞"} left)</button>
              </div>
            </>
          ) : (
            <AnalysePanel symbol={symbol} tfLabel={tfMeta.label} mode={mode} credits={remaining("setups")} running={running} onAnalyse={analyse} cachedAt={analysedAt} />
          )}
          <AllTfSetups symbol={symbol} current={tf} />
          {verdict && !running && <LanesPanel v={verdict} />}
          {verdict && !running && <TrackCard tr={tr} mode={mode} />}
          <DerivativesPanel symbol={symbol} price={verdict?.price} />
        </div>
      </div>
    </div>
  );
}
