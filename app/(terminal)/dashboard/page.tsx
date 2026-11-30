"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Flame, Gauge as GaugeIcon, Newspaper, Sparkles, Star, Wallet } from "lucide-react";
import { ActionBadge } from "@/components/terminal/Verdict";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Gauge } from "@/components/ui/Gauge";
import { Price } from "@/components/ui/Price";
import { Spark } from "@/components/ui/Spark";
import { COINS } from "@/lib/coins";
import { useFng, useGlobal, useMeta, useNews, useTickers } from "@/lib/hooks";
import { predictFor } from "@/lib/news";
import { useApp } from "@/lib/store";
import { useScan } from "@/lib/useScan";
import { getCached } from "@/lib/analysisCache";
import { cn, fmtPct, fmtPrice, fmtUsd, timeAgo } from "@/lib/utils";

const greet = () => { const h = new Date().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

export default function Dashboard() {
  const { user, watchlist, settings, trades, balance, remaining } = useApp();
  const tickers = useTickers();
  const meta = useMeta();
  const fng = useFng();
  const glob = useGlobal();
  const news = useNews();
  const [welcome, setWelcome] = useState(false);
  useEffect(() => { setWelcome(new URLSearchParams(location.search).has("welcome")); }, []);

  const scanSyms = useMemo(() => [...new Set([...watchlist, ...COINS.slice(0, 16).map((c) => c.symbol)])].slice(0, 22), [watchlist]);
  const { rows, running, progress } = useScan(scanSyms, settings.defaultTf);
  const top = Object.values(rows).filter((r) => r.action !== "WAIT").sort((a, b) => b.confidence - a.confidence).slice(0, 6);

  const tick = Object.values(tickers);
  const breadth = tick.length ? tick.filter((t) => t.change24h > 0).length / tick.length : 0;
  const marketNews = news ? predictFor("MARKET", news.items) : null;
  const open = trades.filter((t) => t.status === "open");
  const openPnl = open.reduce((s, t) => s + (t.side === "LONG" ? 1 : -1) * ((tickers[t.symbol]?.price ?? t.entry) - t.entry) * t.qty, 0);
  const equity = balance + open.reduce((s, t) => s + t.margin, 0) + openPnl;
  const heat = COINS.map((c) => tickers[c.symbol]).filter(Boolean).sort((a, b) => b.volumeQuote - a.volumeQuote);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{greet()}, {user?.name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-mute">Here&apos;s what the engine sees across the market right now.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.plan === "Free" && <span className="chip">{remaining("setups")} AI credits left today</span>}
          <Link href="/signals" className="btn-primary py-2">Open scanner <ArrowRight size={15} /></Link>
        </div>
      </div>

      {welcome && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="border-glow card flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
          <Sparkles className="text-mint" />
          <div className="flex-1">
            <div className="font-medium text-white">Welcome to CoinLens{user ? `, ${user.name.split(" ")[0]}` : ""}!</div>
            <div className="text-sm text-mute">Open any coin to get its full AI setup, try the news radar, or paper-trade with your 10,000 USDT.</div>
          </div>
          <Link href="/coin/BTC" className="btn-ghost">Analyse Bitcoin</Link>
          <button onClick={() => setWelcome(false)} className="text-xs text-mute hover:text-white">Dismiss</button>
        </motion.div>
      )}

      {/* pulse */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5">
          <div className="label">Total market cap</div>
          <div className="num mt-2 text-2xl font-semibold text-white">{fmtUsd(glob?.totalMarketCap)}</div>
          <div className={cn("num mt-1 font-mono text-sm", (glob?.marketCapChange24h ?? 0) >= 0 ? "text-bull" : "text-bear")}>{fmtPct(glob?.marketCapChange24h)} 24h</div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <div><div className="text-mute">BTC dominance</div><div className="num font-mono text-white">{glob ? `${glob.btcDominance.toFixed(1)}%` : "—"}</div></div>
            <div><div className="text-mute">24h volume</div><div className="num font-mono text-white">{fmtUsd(glob?.volume24h)}</div></div>
          </div>
        </div>
        <div className="card flex flex-col items-center p-5">
          <div className="label flex w-full items-center gap-1.5"><GaugeIcon size={12} /> Fear &amp; Greed</div>
          {fng ? <Gauge value={fng.value} label={fng.label} size={180} /> : <div className="skeleton mt-4 h-24 w-40" />}
          {fng && <Spark data={fng.history.map((h) => h.value)} w={200} h={26} className="mt-1" />}
        </div>
        <div className="card p-5">
          <div className="label">Market breadth</div>
          <div className="num mt-2 text-2xl font-semibold text-white">{Math.round(breadth * 100)}%</div>
          <div className="text-sm text-mute">of tracked coins up in 24h</div>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-bear/60">
            <motion.div className="h-full bg-bull" initial={{ width: 0 }} animate={{ width: `${breadth * 100}%` }} transition={{ duration: 1 }} />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-mute"><span className="text-bull">{tick.filter((t) => t.change24h > 0).length} up</span><span className="text-bear">{tick.filter((t) => t.change24h <= 0).length} down</span></div>
        </div>
        <div className="card p-5">
          <div className="label flex items-center gap-1.5"><Newspaper size={12} /> News pulse</div>
          {marketNews ? (
            <>
              <div className={cn("mt-2 text-2xl font-semibold", marketNews.bias === "Bullish" ? "text-bull" : marketNews.bias === "Bearish" ? "text-bear" : "text-white")}>{marketNews.bias}</div>
              <div className="text-sm text-mute">{marketNews.count} headlines · score {marketNews.score >= 0 ? "+" : ""}{marketNews.score.toFixed(2)}</div>
              {marketNews.headline && <p className="mt-3 line-clamp-2 text-xs text-white/70">“{marketNews.headline}”</p>}
            </>
          ) : <div className="skeleton mt-3 h-16" />}
        </div>
      </div>

      {/* top setups */}
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-medium text-white"><Flame size={17} className="text-hold" /> Strongest AI setups <span className="text-sm text-mute">· {settings.defaultTf.toUpperCase()}</span></h2>
          {running && <span className="flex items-center gap-2 font-mono text-xs text-mint"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" /> scanning {Math.round(progress * 100)}%</span>}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {top.map((r, i) => (
            <motion.div key={r.symbol} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={`/coin/${r.symbol}?tf=${r.tf}&analyse=1`} className="card-hover block rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                <div className="flex items-center gap-3">
                  <CoinIcon symbol={r.symbol} image={meta[r.symbol]?.image} size={30} />
                  <div className="flex-1">
                    <div className="text-sm font-medium text-white">{r.symbol}</div>
                    <div className="num font-mono text-xs text-mute">${fmtPrice(r.price)}</div>
                  </div>
                  <div className="text-right">
                    <ActionBadge action={r.action} size="sm" />
                    <div className="num mt-1 font-mono text-[10.5px] text-mint">{r.strength?.replace(" setup", "") ?? ""}{r.hit ? ` · ${Math.round(r.hit * 100)}%` : ""}</div>
                  </div>
                </div>
                {(() => {
                  const L = user ? getCached(user.id, r.symbol, r.tf)?.verdict.levels : null;
                  return L ? (
                    <div className="mt-3 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
                      <div className="rounded-lg bg-white/[0.03] py-1.5"><div className="text-[9px] text-mute">ENTRY</div><div className="num text-white">{fmtPrice(L.entry)}</div></div>
                      <div className="rounded-lg bg-bear/[0.06] py-1.5"><div className="text-[9px] text-mute">SL</div><div className="num text-bear">{fmtPrice(L.stop)}</div></div>
                      <div className="rounded-lg bg-bull/[0.06] py-1.5"><div className="text-[9px] text-mute">TP2</div><div className="num text-bull">{fmtPrice(L.tp2)}</div></div>
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center justify-between rounded-lg bg-mint/[0.06] px-3 py-2 text-[11.5px] ring-1 ring-mint/15"><span className="text-white/85">{r.setup ?? "Setup ready"}</span><span className="font-mono text-mint">Analyse · 1 credit →</span></div>
                  );
                })()}
                <p className="mt-3 line-clamp-1 text-xs text-mute">{r.reasons.find((x) => !x.startsWith(r.setup ?? "@@")) ?? r.reasons[0]}</p>
              </Link>
            </motion.div>
          ))}
          {!top.length && (running ? [0, 1, 2].map((k) => <div key={k} className="skeleton h-36" />) : <p className="text-sm text-mute">No coin clears the engine&apos;s threshold right now — that&apos;s a signal too. Check back soon or switch timeframe in settings.</p>)}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        {/* watchlist */}
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-medium text-white"><Star size={16} className="text-hold" /> Watchlist</h2>
            <Link href="/markets" className="text-xs text-mute hover:text-mint">All markets →</Link>
          </div>
          <div className="mt-3 divide-y divide-white/[0.05]">
            {watchlist.map((s) => {
              const t = tickers[s];
              const r = rows[s];
              return (
                <Link key={s} href={`/coin/${s}`} className="flex items-center gap-3 py-3 transition hover:bg-white/[0.02]">
                  <CoinIcon symbol={s} image={meta[s]?.image} size={30} />
                  <div className="w-24"><div className="text-sm font-medium text-white">{s}</div><div className="text-xs text-mute">{COINS.find((c) => c.symbol === s)?.name ?? s}</div></div>
                  <div className="hidden flex-1 sm:block">{r && <Spark data={r.spark} w={120} h={28} />}</div>
                  <div className="ml-auto text-right">
                    <Price value={t?.price} className="font-mono text-sm text-white" />
                    <div className={cn("num font-mono text-xs", (t?.change24h ?? 0) >= 0 ? "text-bull" : "text-bear")}>{fmtPct(t?.change24h)}</div>
                  </div>
                  <div className="w-16 text-right">{r ? <ActionBadge action={r.action} size="sm" /> : <span className="skeleton inline-block h-5 w-12" />}</div>
                </Link>
              );
            })}
            {!watchlist.length && <p className="py-6 text-center text-sm text-mute">Star coins in Markets to build your watchlist.</p>}
          </div>
        </div>

        <div className="space-y-6">
          {/* portfolio */}
          <Link href="/portfolio" className="card card-hover block p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-medium text-white"><Wallet size={16} className="text-mint" /> Paper portfolio</h2>
              <span className="text-xs text-mute">{open.length} open</span>
            </div>
            <div className="num mt-3 text-3xl font-semibold text-white">{equity.toLocaleString("en-US", { maximumFractionDigits: 2 })} <span className="text-base text-mute">USDT</span></div>
            <div className={cn("num mt-1 font-mono text-sm", openPnl >= 0 ? "text-bull" : "text-bear")}>{openPnl >= 0 ? "+" : ""}{openPnl.toFixed(2)} open PnL · {(((equity - 10000) / 10000) * 100).toFixed(2)}% all-time</div>
          </Link>
          {/* news */}
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-medium text-white">Latest headlines</h2>
              <Link href="/news" className="text-xs text-mute hover:text-mint">Radar →</Link>
            </div>
            <div className="mt-3 space-y-3">
              {(news?.items ?? []).slice(0, 5).map((n) => (
                <a key={n.id} href={n.link.startsWith("http") ? n.link : "/news"} target={n.link.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex gap-3">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.sentiment > 0.12 ? "bg-bull" : n.sentiment < -0.12 ? "bg-bear" : "bg-mute")} />
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-[13px] leading-snug text-white/85 hover:text-white">{n.title}</div>
                    <div className="mt-0.5 text-[11px] text-mute">{n.source} · {timeAgo(n.published)}{n.coins.length ? ` · ${n.coins.slice(0, 3).join(", ")}` : ""}</div>
                  </div>
                </a>
              ))}
              {!news && [0, 1, 2].map((k) => <div key={k} className="skeleton h-10" />)}
            </div>
          </div>
        </div>
      </div>

      {/* heatmap */}
      <div className="card p-5">
        <h2 className="font-medium text-white">Market heatmap <span className="text-sm text-mute">· 24h, sized by volume</span></h2>
        <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-8">
          {heat.map((t, i) => {
            const c = t.change24h;
            const a = Math.min(1, Math.abs(c) / 8);
            return (
              <Link key={t.symbol} href={`/coin/${t.symbol}`} className={cn("flex flex-col justify-between rounded-lg p-2.5 transition hover:brightness-125", i < 2 ? "col-span-2 row-span-2 min-h-[132px]" : i < 6 ? "col-span-2 min-h-[64px]" : "min-h-[64px]")} style={{ background: c >= 0 ? `rgba(47,227,154,${0.08 + a * 0.45})` : `rgba(255,77,109,${0.08 + a * 0.45})` }}>
                <span className={cn("font-semibold text-white", i < 2 ? "text-lg" : "text-xs")}>{t.symbol}</span>
                <span className={cn("num font-mono text-white/90", i < 2 ? "text-sm" : "text-[10.5px]")}>{fmtPct(c)}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
