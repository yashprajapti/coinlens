"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Radar, Sparkles } from "lucide-react";
import { CobeGlobe } from "@/components/ui/CobeGlobe";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TickerTape } from "@/components/ui/TickerTape";
import { runAnalysis, type Analysis } from "@/lib/analysis";
import { LANES } from "@/lib/engine";
import { EXCHANGE_HUBS } from "@/lib/news";
import { cn, fmtPrice } from "@/lib/utils";

const ROTATE = ["BTC", "ETH", "SOL", "BNB", "XRP"];

export function ActionPill({ action, className }: { action: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tracking-wider", action === "LONG" ? "bg-bull/15 text-bull ring-1 ring-bull/30" : action === "SHORT" ? "bg-bear/15 text-bear ring-1 ring-bear/30" : "bg-hold/15 text-hold ring-1 ring-hold/30", className)}>
      {action}
    </span>
  );
}

function LiveVerdict() {
  const [i, setI] = useState(0);
  const [res, setRes] = useState<Record<string, Analysis>>({});
  useEffect(() => {
    ROTATE.forEach((s) => runAnalysis(s, "4h", { light: true }).then((a) => setRes((r) => ({ ...r, [s]: a }))).catch(() => {}));
    const iv = setInterval(() => setI((x) => (x + 1) % ROTATE.length), 5200);
    return () => clearInterval(iv);
  }, []);
  const sym = ROTATE[i];
  const v = res[sym]?.verdict;
  return (
    <div className="border-glow glass relative w-full max-w-[380px] rounded-2xl p-4 shadow-2xl shadow-black/60">
      <div className="flex items-center justify-between">
        <span className="label">Live AI verdict · 4H</span>
        <span className="flex items-center gap-1.5 font-mono text-[10px] text-mint"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" /> scanning</span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={sym + (v ? "v" : "l")} initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, filter: "blur(6px)" }} transition={{ duration: 0.45 }}>
          <div className="mt-3 flex items-center gap-3">
            <CoinIcon symbol={sym} size={36} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-white">{sym}/USDT</div>
              <div className="num font-mono text-xs text-mute">{v ? `$${fmtPrice(v.price)}` : "analysing…"}</div>
            </div>
            {v ? <ActionPill action={v.action} /> : <span className="skeleton h-6 w-14" />}
          </div>
          {v ? (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {(v.levels
                  ? [["Entry", v.levels.entry, "text-white"], ["Stop", v.levels.stop, "text-bear"], ["Target", v.levels.tp2, "text-bull"]]
                  : [["Long above", v.triggers.longAbove, "text-bull"], ["Price", v.price, "text-white"], ["Short below", v.triggers.shortBelow, "text-bear"]]
                ).map(([l, x, c]) => (
                  <div key={l as string} className="rounded-xl bg-white/[0.03] px-2 py-2 ring-1 ring-white/[0.05]">
                    <div className="label text-[9px]">{l as string}</div>
                    <div className={cn("num mt-0.5 font-mono text-[12.5px]", c as string)}>{fmtPrice(x as number)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-1.5">
                {v.lanes.map((l) => (
                  <div key={l.lane} className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-mute">{LANES.find((x) => x.id === l.lane)?.label}</span>
                    <div className="relative h-1.5 flex-1 rounded-full bg-white/[0.06]">
                      <div className="absolute top-0 h-full w-px bg-white/20" style={{ left: "50%" }} />
                      <motion.div className={cn("absolute top-0 h-full rounded-full", l.score >= 0 ? "bg-bull" : "bg-bear")} initial={{ width: 0 }} animate={{ width: `${Math.min(50, Math.abs(l.score) * 60)}%` }} style={l.score >= 0 ? { left: "50%" } : { right: "50%" }} transition={{ duration: 0.8 }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
                <span className="text-[11px] text-mute">{v.action === "WAIT" ? (v.watch && v.watch.dir ? `${v.watch.dir === 1 ? "Long" : "Short"} trigger · ${v.watch.distAtr.toFixed(1)} ATR away` : "Waiting for a trend") : `${v.strength?.label ?? "Setup"} · tested hit rate`}</span>
                <span className="num font-mono text-sm font-semibold text-white">{v.action === "WAIT" ? "WAIT" : `${Math.round((v.strength?.hit ?? 0.6) * 100)}%`}</span>
              </div>
            </>
          ) : (
            <div className="mt-4 space-y-2">{[0, 1, 2, 3].map((k) => <div key={k} className="skeleton h-4" />)}</div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function Hero() {
  const markers = useMemo(() => EXCHANGE_HUBS.map(([, lat, lng]) => ({ location: [lat, lng] as [number, number], size: 0.06 })), []);
  return (
    <section className="relative overflow-hidden pt-28 sm:pt-32">
      <div className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-60" />
      <div className="pointer-events-none absolute -left-40 top-10 h-[480px] w-[480px] animate-float rounded-full bg-mint/[0.12] blur-[120px]" />
      <div className="pointer-events-none absolute -right-32 top-40 h-[520px] w-[520px] animate-float rounded-full bg-iris/[0.14] blur-[130px] [animation-delay:-6s]" />

      <div className="container-x relative grid items-center gap-10 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="flex flex-wrap items-center gap-2">
            <span className="eyebrow"><Sparkles size={12} className="text-mint" /> AI trading intelligence</span>
            <StatusBadge />
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.08 }} className="mt-6 text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.035em] text-white sm:text-6xl lg:text-[4.3rem]">
            See the trade <br className="hidden sm:block" />
            <span className="text-grad">before the market does.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.16 }} className="mt-6 max-w-xl text-base leading-relaxed text-mute sm:text-lg">
            CoinLens runs <span className="text-white">26 proven strategies</span> — trend, momentum, smart-money structure, order flow, news and macro — across <span className="text-white">5 independent AI lanes</span>, then reconciles them into one clear setup: <span className="text-white">entry, stop-loss and three targets</span>. For 400+ coins, live.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.24 }} className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary px-5 py-3 text-[15px]">Create free account <ArrowRight size={16} /></Link>
            <Link href="/login" className="btn-ghost px-5 py-3 text-[15px]">Log in</Link>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-10 grid max-w-lg grid-cols-4 gap-4 border-t border-white/[0.06] pt-6">
            {[["26", "strategies"], ["5", "AI lanes"], ["400+", "coins"], ["24/7", "live scan"]].map(([a, b]) => (
              <div key={b}>
                <div className="text-2xl font-semibold tracking-tight text-white">{a}</div>
                <div className="text-xs text-mute">{b}</div>
              </div>
            ))}
          </motion.div>
        </div>

        <div className="relative mx-auto aspect-square w-full max-w-[600px]">
          <div className="absolute inset-[6%] rounded-full bg-mint/[0.07] blur-3xl" />
          <div className="absolute inset-0 animate-spin-slow rounded-full border border-dashed border-white/[0.06]" />
          <div className="absolute inset-[9%] rounded-full border border-white/[0.04]" />
          <CobeGlobe markers={markers} className="relative" />
          <div className="absolute bottom-[4%] left-1/2 w-[88%] -translate-x-1/2 sm:bottom-[6%] sm:left-auto sm:right-[-2%] sm:w-auto sm:translate-x-0">
            <LiveVerdict />
          </div>
        </div>
      </div>

      <div className="relative mt-14 border-y border-white/[0.06] bg-void-900/60 backdrop-blur">
        <TickerTape />
      </div>
    </section>
  );
}
