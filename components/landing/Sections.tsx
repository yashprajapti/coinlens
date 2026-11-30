"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { Activity, ArrowRight, Bot, BookOpenCheck, CandlestickChart, Check, ChevronDown, FlaskConical, Globe2, Layers, LineChart, Newspaper, Radar, ScanSearch, ShieldCheck, Target, Wallet, Waves, Zap } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CobeGlobe } from "@/components/ui/CobeGlobe";
import { Reveal } from "@/components/ui/Reveal";
import { LANES, STRATEGY_CATALOG } from "@/lib/engine";
import { PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

const LANE_ICON = { technical: LineChart, structure: Layers, flow: Waves, news: Newspaper, macro: Globe2 } as const;

function Heading({ eyebrow, title, sub }: { eyebrow: string; title: React.ReactNode; sub?: string }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-5xl">{title}</h2>
      {sub && <p className="mt-4 text-base leading-relaxed text-mute sm:text-lg">{sub}</p>}
    </Reveal>
  );
}

/* ------------------------------ engine ------------------------------ */
export function Engine() {
  return (
    <section id="engine" className="relative py-24 sm:py-32">
      <div className="container-x">
        <Heading eyebrow="The verdict engine" title={<>Five lanes. <span className="text-grad">One decision.</span></>} sub="Every coin is read by five independent AI lanes. Each one votes. The engine weighs them, checks for conflicts, and only calls a trade when the evidence lines up." />
        <div className="mt-16 grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
          <div className="space-y-3">
            {LANES.map((l, i) => {
              const Icon = LANE_ICON[l.id];
              const n = STRATEGY_CATALOG.filter((s) => s.lane === l.id).length;
              return (
                <Reveal key={l.id} delay={i * 0.06}>
                  <div className="card card-hover group flex items-center gap-4 p-4">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-mint/10 text-mint ring-1 ring-mint/20"><Icon size={20} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-white">{l.label}</span>
                        <span className="chip text-[10px]">{n} strategies</span>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-mute">{l.blurb}</p>
                    </div>
                    <div className="text-right">
                      <div className="num font-mono text-lg text-white">{Math.round(l.weight * 100)}%</div>
                      <div className="label text-[9px]">weight</div>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
          <div className="hidden h-full items-center justify-center lg:flex">
            <svg width="120" height="360" viewBox="0 0 120 360" className="overflow-visible">
              {[0, 1, 2, 3, 4].map((i) => (
                <motion.path key={i} d={`M0 ${36 + i * 72} C 60 ${36 + i * 72}, 60 180, 120 180`} stroke="url(#lg)" strokeWidth="1.5" fill="none" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.2, delay: i * 0.1 }} />
              ))}
              <defs>
                <linearGradient id="lg" x1="0" x2="1"><stop stopColor="#2EF2C8" stopOpacity=".2" /><stop offset="1" stopColor="#2EF2C8" /></linearGradient>
              </defs>
            </svg>
          </div>
          <Reveal delay={0.2}>
            <div className="border-glow card relative overflow-hidden p-6">
              <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-bull/10 blur-3xl" />
              <div className="flex items-center justify-between">
                <span className="label">Reconciled verdict</span>
                <span className="rounded-lg bg-bull/15 px-2.5 py-1 font-mono text-xs font-semibold text-bull ring-1 ring-bull/30">LONG · 78%</span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {[["Entry zone", "Current → pullback to demand", Target], ["Stop-loss", "Below structure / ATR-clamped", ShieldCheck], ["TP1 · TP2", "0.8R (bank 50%, stop → entry) and 4R", Zap], ["TP3", "Next liquidity pool", Activity]].map(([a, b, I]: any) => (
                  <div key={a} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.05]">
                    <I size={16} className="text-mint" />
                    <div className="mt-2 text-sm font-medium text-white">{a}</div>
                    <div className="text-xs text-mute">{b}</div>
                  </div>
                ))}
              </div>
              <ul className="mt-5 space-y-2 text-sm text-white/80">
                {["Trade calls come only from trend breakouts that stayed profitable out-of-sample on 30m → 1D", "Only trades in the direction of the daily trend — never against it", "Reads CLOSED candles only and refuses to chase a move that already ran", "Every call shows its tested record and this coin's own record, fees included"].map((x) => (
                  <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-mint" /> {x}</li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ proof ------------------------------ */
export function Proof() {
  // out-of-sample (unseen last 40% of history), 10 coins, fees included, one trade at a time — .scratch/lab.py, ml.py, limit.py
  const rows = [
    ["12H · AI pick", "332", "63%", "+0.23R"],
    ["2H · Trend breakout", "365", "66%", "+0.24R"],
    ["4H · Breakout, pullback entry", "519", "64%", "+0.19R"],
    ["6H · Breakout retest", "308", "60%", "+0.15R"],
    ["6H · MACD trend cross", "597", "45%*", "+0.15R"],
    ["1D · Supertrend flip", "246", "51%*", "+0.17R"],
    ["1H · AI pick", "2,124", "61%", "+0.10R"],
  ];
  return (
    <section className="relative pb-8">
      <div className="container-x">
        <Reveal>
          <div className="card grid gap-6 p-6 sm:p-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
            <div>
              <span className="eyebrow">Tested on real data</span>
              <h3 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Numbers, not promises.</h3>
              <p className="mt-3 text-sm leading-relaxed text-mute">Every rule was replayed candle-by-candle on real Binance data for 10 coins (BTC, ETH, BNB, SOL, XRP, ADA, DOGE, AVAX, LINK, DOT) and every timeframe was judged only on the last 40% of its history — data the rules never saw while being built. We tested 16 famous strategies on 8 timeframes; only the ones that stayed profitable on the unseen data give trade calls. On 5m / 15m / 30m none did — so those charts use the 1H / 4H setups.  Fees included, 50% taken at TP1 with the stop moved to entry.</p>
              <p className="mt-3 text-xs text-mute/80">Past results don&apos;t guarantee future ones. Every coin page shows the engine&apos;s own live record on that chart.</p>
            </div>
            <div className="overflow-hidden rounded-xl ring-1 ring-white/[0.07]">
              <div className="grid grid-cols-4 bg-white/[0.04] px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-wider text-mute"><span>Setup</span><span className="text-right">Trades</span><span className="text-right">Winners</span><span className="text-right">Avg / trade</span></div>
              {rows.map((r) => (
                <div key={r[0]} className="grid grid-cols-4 border-t border-white/[0.05] px-4 py-3.5 text-sm">
                  <span className="text-white">{r[0]}</span><span className="num text-right font-mono text-white/80">{r[1]}</span><span className="num text-right font-mono text-bull">{r[2]}</span><span className="num text-right font-mono text-bull">{r[3]}</span>
                </div>
              ))}
              <div className="border-t border-white/[0.05] px-4 py-3 text-[11.5px] text-mute">R = your risk per trade. +0.20R means risking ₹1,000 returned ₹200 per trade on average. Most trades are small; a few trend runs pay for the losers. "Winners" = trades that reached TP1 (0.8R; * = 1.5R targets, so a lower hit rate with bigger wins).</div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------ features ------------------------------ */
const FEATURES = [
  { icon: Target, title: "AI trade setups", text: "Entry zone, structural stop-loss, three targets, risk-reward and invalidation — for any coin, on every timeframe from 5m to 1D — plus a market read and scalp plan when there is no setup.", span: "lg:col-span-2" },
  { icon: CandlestickChart, title: "Pro charts, 400+ coins", text: "Live candlesticks with EMA, Bollinger, RSI and MACD panes, plus the engine's levels drawn on the chart." },
  { icon: ScanSearch, title: "Signal scanner", text: "Scan the whole market in seconds and rank the strongest longs and shorts by confidence." },
  { icon: Radar, title: "Global news radar", text: "A 3D globe that pulses where the news breaks, with sentiment, impact and per-coin predictions.", span: "lg:col-span-2" },
  { icon: FlaskConical, title: "Strategy lab", text: "Write a strategy in plain English and backtest it instantly — equity curve, win rate, drawdown, Sharpe." },
  { icon: Wallet, title: "Paper trading", text: "Trade the AI's setups with 10,000 virtual USDT. Stops and targets execute automatically." },
  { icon: Bot, title: "AI copilot", text: "Ask “should I long SOL on the 4H?” and get an answer computed from live data — not a guess." },
  { icon: BookOpenCheck, title: "Setup journal", text: "Every setup you take is tracked to TP or SL so you can see what actually works." },
];

export function Features() {
  return (
    <section id="features" className="relative py-24 sm:py-32">
      <div className="container-x">
        <Heading eyebrow="The terminal" title={<>Everything a trader needs. <span className="text-grad">Nothing they don&apos;t.</span></>} sub="Eight focused tools, each on its own page, all sharing the same brain." />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 4) * 0.06} className={f.span}>
              <div className="card card-hover group relative h-full overflow-hidden p-6">
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-mint/0 blur-2xl transition duration-500 group-hover:bg-mint/10" />
                <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-mint/20 to-iris/20 text-white ring-1 ring-white/10"><f.icon size={20} /></div>
                <h3 className="mt-5 text-lg font-medium text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mute">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ radar ------------------------------ */
const RADAR_POINTS: [string, number, number, number][] = [
  ["New York", 40.71, -74.0, 0.1], ["Washington", 38.9, -77.04, 0.08], ["London", 51.51, -0.13, 0.08], ["Brussels", 50.85, 4.35, 0.05], ["Dubai", 25.2, 55.27, 0.07],
  ["Mumbai", 19.08, 72.88, 0.06], ["Singapore", 1.35, 103.82, 0.07], ["Hong Kong", 22.32, 114.17, 0.08], ["Seoul", 37.57, 126.98, 0.06], ["Tokyo", 35.68, 139.69, 0.07],
  ["São Paulo", -23.55, -46.63, 0.05], ["Lagos", 6.52, 3.38, 0.04], ["Sydney", -33.87, 151.21, 0.04], ["Zurich", 47.37, 8.54, 0.05], ["San Francisco", 37.77, -122.42, 0.06],
];
export function RadarSection() {
  const markers = useMemo(() => RADAR_POINTS.map(([, a, b, s]) => ({ location: [a, b] as [number, number], size: s })), []);
  return (
    <section id="radar" className="relative overflow-hidden py-24 sm:py-32">
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[600px] -translate-y-1/2 bg-[radial-gradient(ellipse_at_center,rgba(124,108,255,.12),transparent_60%)]" />
      <div className="container-x relative grid items-center gap-12 lg:grid-cols-2">
        <Reveal>
          <span className="eyebrow"><Radar size={12} className="text-mint" /> News radar</span>
          <h2 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-5xl">The world&apos;s crypto news, <span className="text-grad">radiating in real time.</span></h2>
          <p className="mt-5 text-base leading-relaxed text-mute sm:text-lg">
            Headlines from nine major crypto newsrooms are scored for sentiment and impact, tagged to the coins they move, and pinned to where they happened. Hot spots pulse on a 3D globe — and feed straight into every coin&apos;s verdict.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            {[["Sentiment", "Lexicon + negation-aware scoring"], ["Impact", "ETF, SEC, Fed, hacks weigh more"], ["Coin tagging", "Tickers & project names"], ["Prediction", "Recency-weighted bias per coin"]].map(([a, b]) => (
              <div key={a} className="card p-4">
                <div className="text-sm font-medium text-white">{a}</div>
                <div className="mt-1 text-xs text-mute">{b}</div>
              </div>
            ))}
          </div>
          <Link href="/news" className="btn-ghost mt-8">Open the radar <ArrowRight size={16} /></Link>
        </Reveal>
        <Reveal delay={0.1}>
          <div className="relative mx-auto aspect-square w-full max-w-[540px]">
            {[0, 1, 2].map((i) => (
              <span key={i} className="absolute inset-[18%] animate-pulse-ring rounded-full border border-mint/30" style={{ animationDelay: `${i * 0.7}s` }} />
            ))}
            <CobeGlobe markers={markers} speed={0.0045} glow={[0.49, 0.42, 1]} />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------ strategies ------------------------------ */
export function Strategies() {
  const [lane, setLane] = useState<string>("all");
  const list = STRATEGY_CATALOG.filter((s) => lane === "all" || s.lane === lane);
  return (
    <section id="strategies" className="relative py-24 sm:py-32">
      <div className="container-x">
        <Heading eyebrow="Strategy library" title={<>26 strategies traders <span className="text-grad">actually use.</span></>} sub="From classic indicators to smart-money concepts and derivatives flow — all running on every analysis." />
        <div className="mt-10 flex flex-wrap justify-center gap-1.5">
          {[["all", "All"], ...LANES.map((l) => [l.id, l.label])].map(([id, l]) => (
            <button key={id} onClick={() => setLane(id)} className={cn("tab", lane === id && "tab-on")}>{l}</button>
          ))}
        </div>
        <motion.div layout className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => (
            <motion.div layout key={s.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="card flex items-start gap-3 p-4">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-mint shadow-[0_0_12px_#2EF2C8]" />
              <div>
                <div className="text-sm font-medium text-white">{s.name}</div>
                <div className="mt-0.5 text-xs text-mute">{s.desc}</div>
              </div>
              <span className="label ml-auto shrink-0 text-[9px]">{s.lane}</span>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------ pricing ------------------------------ */
export function PricingCards({ current, onPick }: { current?: string; onPick?: (p: "Free" | "Pro" | "Elite") => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {PLANS.map((p) => (
        <div key={p.id} className={cn("card relative flex flex-col p-6", p.highlight && "border-glow bg-void-800/80")}>
          {p.highlight && <span className="absolute -top-3 left-6 rounded-full bg-mint px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-void-950">Most popular</span>}
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-medium text-white">{p.id}</h3>
            {current === p.id && <span className="chip border-mint/30 text-mint">Current plan</span>}
          </div>
          <p className="mt-1 text-sm text-mute">{p.tagline}</p>
          <div className="mt-5 flex items-end gap-1">
            <span className="text-4xl font-semibold tracking-tight text-white">₹{p.price.toLocaleString("en-IN")}</span>
            <span className="mb-1 text-sm text-mute">/month</span>
          </div>
          <ul className="mt-6 flex-1 space-y-2.5">
            {p.features.map((f) => (
              <li key={f} className="flex gap-2 text-sm text-white/80"><Check size={16} className="mt-0.5 shrink-0 text-mint" /> {f}</li>
            ))}
          </ul>
          {onPick ? (
            <button disabled={current === p.id} onClick={() => onPick(p.id)} className={cn("mt-7", p.highlight ? "btn-primary" : "btn-ghost")}>
              {current === p.id ? "Active" : p.price === 0 ? "Switch to Free" : `Upgrade to ${p.id}`}
            </button>
          ) : (
            <Link href={`/signup?plan=${p.id}`} className={cn("mt-7", p.highlight ? "btn-primary" : "btn-ghost")}>{p.cta}</Link>
          )}
        </div>
      ))}
    </div>
  );
}

export function Pricing() {
  return (
    <section id="pricing" className="relative py-24 sm:py-32">
      <div className="container-x">
        <Heading eyebrow="Pricing" title={<>Start free. <span className="text-grad">Upgrade when it pays.</span></>} sub="Every plan includes the full 26-strategy engine. Paid plans remove the limits." />
        <div className="mt-14"><PricingCards /></div>
      </div>
    </section>
  );
}

/* ------------------------------ faq ------------------------------ */
const FAQ = [
  ["Where does the data come from?", "Prices, candles and live ticks stream from Binance's public market data. Market caps and global stats come from CoinGecko, sentiment from the Crypto Fear & Greed Index, funding and open interest from Binance futures, and headlines from nine crypto newsrooms."],
  ["How is a trade setup decided?", "26 strategies vote inside five lanes (technical, structure, flow, news, macro). Lane scores are weighted into one score. The engine only calls LONG or SHORT above a threshold and refuses to trade when technicals and market structure disagree."],
  ["Do I need an API key?", "No. Everything runs without keys. Optionally add a free Google Gemini key in settings to let the copilot write longer, conversational answers on top of the engine's numbers."],
  ["Is my data saved?", "Yes. Your watchlist, paper trades, strategies and setup journal are stored in your account and sync across devices."],
];
export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section className="relative py-20">
      <div className="container-x max-w-3xl">
        <Heading eyebrow="FAQ" title="Questions, answered." />
        <div className="mt-10 space-y-2">
          {FAQ.map(([q, a], i) => (
            <div key={q} className="card overflow-hidden">
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-medium text-white">
                {q}
                <ChevronDown size={18} className={cn("shrink-0 text-mute transition", open === i && "rotate-180")} />
              </button>
              <motion.div initial={false} animate={{ height: open === i ? "auto" : 0, opacity: open === i ? 1 : 0 }} className="overflow-hidden">
                <p className="px-5 pb-5 text-sm leading-relaxed text-mute">{a}</p>
              </motion.div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ cta + footer ------------------------------ */
export function Cta() {
  return (
    <section className="relative py-24">
      <div className="container-x">
        <Reveal>
          <div className="border-glow card relative overflow-hidden px-6 py-16 text-center sm:px-16">
            <div className="bg-grid mask-radial absolute inset-0 opacity-50" />
            <div className="absolute left-1/2 top-0 h-60 w-[70%] -translate-x-1/2 rounded-full bg-mint/15 blur-[100px]" />
            <div className="relative">
              <h2 className="text-3xl font-semibold tracking-[-0.03em] text-white sm:text-5xl">Stop guessing. <span className="text-grad">Start reading the market.</span></h2>
              <p className="mx-auto mt-4 max-w-xl text-mute">Create a free account in ten seconds and get your first AI trade setup right away.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link href="/signup" className="btn-primary px-6 py-3 text-[15px]">Create free account <ArrowRight size={16} /></Link>
                <Link href="/login" className="btn-ghost px-6 py-3 text-[15px]">I have an account</Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06] py-10">
      <div className="container-x flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo small />
          <p className="mt-3 text-sm text-mute">Designed &amp; built by <span className="text-white">Yash Prajapati</span></p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-mute">
          <a href="#engine" className="hover:text-white">Engine</a>
          <a href="#features" className="hover:text-white">Features</a>
          <a href="#pricing" className="hover:text-white">Pricing</a>
          <Link href="/login" className="hover:text-white">Log in</Link>
          <Link href="/signup" className="hover:text-white">Sign up</Link>
        </nav>
      </div>
      <div className="container-x mt-8 flex flex-col gap-2 border-t border-white/[0.04] pt-6 text-xs text-mute/80 sm:flex-row sm:justify-between">
        <span>© {new Date().getFullYear()} CoinLens · Yash Prajapati</span>
        <span>Signals are analysis, not financial advice. Trade at your own risk.</span>
      </div>
    </footer>
  );
}
