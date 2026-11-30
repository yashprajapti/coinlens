"use client";

import Link from "next/link";
import { AlertTriangle, CalendarDays, Clock, Newspaper, Target, TrendingDown, TrendingUp } from "lucide-react";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { ConfidenceRing } from "@/components/terminal/Verdict";
import type { NewsVerdict } from "@/lib/newsverdict";
import { relDays } from "@/lib/sessions";
import { cn } from "@/lib/utils";

const col = (s: number) => (s > 0.08 ? "#22E68C" : s < -0.08 ? "#FF4060" : "#FAC43C");

/** Chart-style verdict for the news flow — no paragraphs, just the call and the evidence. */
export function NewsVerdictCard({ v, compact = false }: { v: NewsVerdict; compact?: boolean }) {
  const action = v.bias === "BULLISH" ? "LONG" : v.bias === "BEARISH" ? "SHORT" : "WAIT";
  const Icon = v.bias === "BULLISH" ? TrendingUp : v.bias === "BEARISH" ? TrendingDown : Newspaper;
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">AI news verdict · market · next 24h</div>
          <div className={cn("mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-mono text-[17px] font-bold tracking-wider ring-1", v.bias === "BULLISH" ? "bg-bull/15 text-bull ring-bull/30" : v.bias === "BEARISH" ? "bg-bear/15 text-bear ring-bear/30" : "bg-hold/15 text-hold ring-hold/30")}>
            <Icon size={16} /> {v.bias}
          </div>
          <div className="mt-1.5 text-[11.5px] text-mute">{v.stories} stories · score {v.score >= 0 ? "+" : ""}{v.score.toFixed(2)}</div>
        </div>
        <ConfidenceRing value={v.confidence} action={action} size={compact ? 64 : 76} />
      </div>

      {/* lanes */}
      <div className="mt-4 space-y-2">
        {v.lanes.map((l) => (
          <div key={l.kind} className="grid grid-cols-[88px_1fr_54px] items-center gap-2 text-[12px]">
            <span className="text-white/80">{l.label}</span>
            <div className="relative h-1.5 rounded-full bg-white/[0.06]">
              <i className="absolute left-1/2 top-0 h-1.5 w-px bg-white/20" />
              <i className="absolute top-0 h-1.5 rounded-full" style={{ background: col(l.score), left: l.score >= 0 ? "50%" : `${50 + Math.max(-1, l.score) * 50}%`, width: `${Math.min(1, Math.abs(l.score)) * 50}%` }} />
            </div>
            <span className="text-right font-mono text-[11px]" style={{ color: col(l.score) }}>{l.n ? `${l.score >= 0 ? "+" : ""}${l.score.toFixed(2)}` : "—"}</span>
          </div>
        ))}
      </div>

      {/* why */}
      {v.why?.length > 0 && (
        <div className={cn("mt-4 rounded-xl p-3 ring-1", v.bias === "BULLISH" ? "bg-bull/[0.05] ring-bull/15" : v.bias === "BEARISH" ? "bg-bear/[0.05] ring-bear/15" : "bg-hold/[0.05] ring-hold/15")}>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Why {v.bias.toLowerCase()}</div>
          <ul className="mt-1.5 space-y-1.5 text-[12.5px] leading-snug text-white/90">{v.why.map((w) => <li key={w}>{w}</li>)}</ul>
          {v.check && <div className={cn("mt-2 border-t border-white/[0.06] pt-2 text-[11.5px]", v.check.agrees === true ? "text-bull" : v.check.agrees === false ? "text-bear" : "text-hold")}>{v.check.text}</div>}
        </div>
      )}

      {/* drivers */}
      <div className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Key drivers · what each one does to price</div>
      <div className="mt-1.5 space-y-2">
        {v.drivers.slice(0, compact ? 3 : 6).map((d) => (
          <a key={d.title} href={d.link.startsWith("http") ? d.link : undefined} target="_blank" rel="noreferrer" className="block rounded-lg px-1.5 py-1 text-[12.5px] leading-snug hover:bg-white/[0.03]">
            <div className="flex gap-2">
              <i className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: col(d.dir === 1 ? 1 : d.dir === -1 ? -1 : 0) }} />
              <span className="text-white/90">{d.title} <span className="text-mute">· {d.source}{d.place && d.place !== "Global" ? ` · ${d.place}` : ""}</span></span>
            </div>
            {d.why && (
              <div className="ml-4 mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <span className="rounded bg-white/[0.05] px-1.5 py-px text-white/70">{d.icon} {d.cat}</span>
                <span className="font-semibold" style={{ color: col(d.dir) }}>{d.dir === 1 ? "▲ bullish" : d.dir === -1 ? "▼ bearish" : "• neutral"}</span>
                <span className="text-mute">{d.why}</span>
              </div>
            )}
          </a>
        ))}
      </div>

      {/* coins */}
      {v.coins.length > 0 && (
        <>
          <div className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Coins most affected</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {v.coins.map((c) => (
              <Link key={c.symbol} href={`/coin/${c.symbol}`} className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[12px] hover:border-mint/40">
                <CoinIcon symbol={c.symbol} size={16} />
                <span className="text-white">{c.symbol}</span>
                <span className="font-mono text-[11px]" style={{ color: c.bias === "Bullish" ? "#22E68C" : c.bias === "Bearish" ? "#FF4060" : "#FAC43C" }}>{c.move >= 0 ? "+" : ""}{c.move.toFixed(1)}%</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* playbook */}
      <div className="mt-4 rounded-xl bg-gradient-to-r from-mint/[0.07] to-iris/[0.05] p-3 ring-1 ring-mint/15">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-mint"><Target size={11} /> Playbook</div>
        <ul className="mt-1.5 space-y-1 text-[12.5px] text-white/90">{v.playbook.map((p) => <li key={p} className="flex gap-2"><span className="text-mint">›</span>{p}</li>)}</ul>
      </div>

      {/* risk + timing */}
      <div className="mt-3 space-y-1.5 text-[12px]">
        {v.risks.map((r) => <div key={r} className="flex gap-2 text-[#FAC43C]"><AlertTriangle size={13} className="mt-0.5 shrink-0" /><span className="text-white/80">{r}</span></div>)}
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-mute">
          <span className="flex items-center gap-1.5"><Clock size={12} />{v.session}</span>
          {v.nextEvent && <span className="flex items-center gap-1.5"><CalendarDays size={12} />{v.nextEvent.name} · {relDays(v.nextEvent.date)}</span>}
        </div>
      </div>
      <p className="mt-3 text-[10.5px] text-mute/70">Generated {new Date(v.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · news analysis, not financial advice.</p>
    </div>
  );
}
