"use client";

import Link from "next/link";
import { ExternalLink, ShieldAlert, Wallet } from "lucide-react";
import { ActionBadge, StrengthRing } from "@/components/terminal/Verdict";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import type { CopilotCard } from "@/lib/copilot";
import { cn, fmtPct, fmtPrice } from "@/lib/utils";

/** The chart's verdict panel, inside the chat — so an answer looks like the analysis next to the chart. */
export function ChatVerdict({ c, hi }: { c: CopilotCard; hi?: boolean }) {
  const v = c.verdict;
  if (!v) return null;
  const L = v.levels;
  const pct = (x: number) => fmtPct(((x - (L?.entry ?? v.price)) / (L?.entry ?? v.price)) * 100);
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border bg-void-900/60 p-4", v.action === "LONG" ? "border-bull/25" : v.action === "SHORT" ? "border-bear/25" : "border-white/[0.08]")}>
      <div className={cn("pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-3xl", v.action === "LONG" ? "bg-bull/10" : v.action === "SHORT" ? "bg-bear/10" : "bg-hold/[0.07]")} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CoinIcon symbol={c.symbol} size={22} />
            <Link href={`/coin/${c.symbol}?tf=${c.tf}`} className="text-[15px] font-semibold text-white hover:text-mint">{c.symbol}<span className="text-mute">/USDT</span></Link>
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-mute">{c.tf.toUpperCase()}</span>
          </div>
          <div className="mt-2 flex items-center gap-2"><ActionBadge action={v.action} /><span className="num font-mono text-sm text-white">${fmtPrice(v.price)}</span></div>
          {v.setup && v.action !== "WAIT" && <div className="mt-1.5 text-[12px] text-mint">{v.strength?.label ?? v.setup.name} · {v.setup.name}</div>}
        </div>
        <StrengthRing v={v} size={70} />
      </div>

      {L ? (
        <div className="relative mt-3 grid grid-cols-2 gap-1.5 text-[12px] sm:grid-cols-4">
          {[[L.limit ? "Limit" : "Entry", L.limit ? fmtPrice(L.entry) : `${fmtPrice(Math.min(...L.entryZone))}–${fmtPrice(Math.max(...L.entryZone))}`, L.limit ? "text-hold" : "text-white"], ["Stop", `${fmtPrice(L.stop)} · ${pct(L.stop)}`, "text-bear"], [`TP1 · ${L.rr[0]}R`, `${fmtPrice(L.tp1)} · ${pct(L.tp1)}`, "text-bull"], [`TP2 · ${L.rr[1]}R`, `${fmtPrice(L.tp2)} · ${pct(L.tp2)}`, "text-bull"]].map(([a, b, col]) => (
            <div key={a} className="rounded-lg bg-white/[0.035] px-2.5 py-2">
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-mute">{a}</div>
              <div className={cn("num mt-0.5 font-mono text-[12px]", col)}>{b}</div>
            </div>
          ))}
        </div>
      ) : v.watch && v.watch.dir !== 0 ? (
        <div className={cn("relative mt-3 rounded-lg px-3 py-2 text-[12.5px] ring-1", v.watch.dir === 1 ? "bg-bull/[0.06] ring-bull/20" : "bg-bear/[0.06] ring-bear/20")}>
          <span className="font-mono text-[10px] uppercase tracking-wider text-mute">{hi ? "Trigger" : "Trigger"}</span>{" "}
          <span className="text-white">{v.watch.dir === 1 ? "LONG" : "SHORT"} {hi ? "agar" : "on a"} {v.watch.tf} close {v.watch.dir === 1 ? (hi ? "upar" : "above") : (hi ? "neeche" : "below")} <b className="font-mono">{fmtPrice(v.watch.level)}</b></span>
          <span className="text-mute"> · {v.watch.distAtr.toFixed(1)} ATR {hi ? "door" : "away"}</span>
        </div>
      ) : null}

      {c.mtf && c.mtf.length > 0 && (
        <div className="relative mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-mono text-[10px] uppercase tracking-wider text-mute">{hi ? "Doosre TF" : "Other TFs"}</span>
          {c.mtf.map((m) => <span key={m.tf} className="flex items-center gap-1 rounded-md bg-white/[0.04] px-1.5 py-0.5 text-white/80">{m.tf.toUpperCase()} <ActionBadge action={m.action} size="sm" /></span>)}
          {c.newsBias && <span className={cn("rounded-md bg-white/[0.04] px-1.5 py-0.5", c.newsBias === "Bullish" ? "text-bull" : c.newsBias === "Bearish" ? "text-bear" : "text-hold")}>News {c.newsBias}</span>}
        </div>
      )}

      {L && (
        <div className="relative mt-3 flex items-start gap-2 rounded-lg bg-white/[0.03] p-2.5 text-[11.5px] text-mute">
          <ShieldAlert size={13} className="mt-0.5 shrink-0 text-hold" />
          <span>{hi ? `SL ${fmtPrice(L.stop)} ke bahar close = setup khatam. TP1 pe 50% book, SL entry pe.` : `Invalid beyond ${fmtPrice(L.stop)}. Book 50% at TP1, stop to entry.`}</span>
        </div>
      )}
      <div className="relative mt-3 flex gap-2">
        {L && (
          <button onClick={() => openTradeTicket({ symbol: c.symbol, side: v.action as "LONG" | "SHORT", entry: v.price, stop: L.stop, tp1: L.tp1, tp2: L.tp2, tp3: L.tp3, tf: c.tf, confidence: v.confidence, source: "ai" })} className={cn("h-9 flex-1 text-[13px]", v.action === "SHORT" ? "btn-bear" : "btn-bull")}><Wallet size={14} /> {hi ? "Paper trade" : "Paper trade"}</button>
        )}
        <Link href={`/coin/${c.symbol}?tf=${c.tf}`} className="btn-ghost h-9 flex-1 text-[13px]"><ExternalLink size={13} /> {hi ? "Chart kholo" : "Open chart"}</Link>
      </div>
    </div>
  );
}
