"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Layers, Loader2 } from "lucide-react";
import { getCandles, type Candle } from "@/lib/market";
import { nextTrigger, SWING, SWING_TFS, type SwingTf } from "@/lib/swing";
import { atr } from "@/lib/indicators";
import { liveSetups } from "@/lib/allSetups";
import { instOf } from "@/lib/strategies";
import { loadAiModels } from "@/lib/ai";
import { cn, fmtPrice } from "@/lib/utils";

const SEC: Record<SwingTf, number> = { "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200, "1d": 86400 };
const closed = (c: Candle[], sec: number) => (c.length > 1 && c[c.length - 1].time + sec > Date.now() / 1000 + 1 ? c.slice(0, -1) : c);

interface Row { tf: SwingTf; live: { dir: 1 | -1; label: string; name: string; entry: number; stop: number; tp1: number; pending?: boolean; more: number } | null; trig: { dir: 1 | -1 | 0; level: number; dist: number } | null }

/** Every validated timeframe for this coin at once — so "WAIT" on one chart never hides a live setup on another. */
export function AllTfSetups({ symbol, current }: { symbol: string; current: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    let dead = false;
    setRows(null);
    (async () => {
      try {
        const inst = instOf(symbol);
        await loadAiModels().catch(() => {});
        const day = closed(await getCandles(symbol, "1d", 400), 86400);
        const out = await Promise.all(SWING_TFS.map(async (tf): Promise<Row> => {
          try {
            const c = tf === "1d" ? day : closed(await getCandles(symbol, tf as any, 700), SEC[tf]);
            const ls = liveSetups(c, day, tf, inst);
            if (ls[0]) return { tf, live: { dir: ls[0].dir, label: ls[0].label, name: ls[0].name, entry: ls[0].entry, stop: ls[0].stop, tp1: ls[0].tp1, pending: ls[0].pending, more: ls.length - 1 }, trig: null };
            if (inst === "gold") return { tf, live: null, trig: null };
            const t = nextTrigger(c, day, tf);
            if (!t) return { tf, live: null, trig: null };
            const A = atr(c), a = A[A.length - 1] || 1, px = c[c.length - 1].close;
            const dir = t.daily.dir as 1 | -1 | 0;
            const level = dir === -1 ? t.shortBelow : t.longAbove;
            return { tf, live: null, trig: { dir, level, dist: Math.abs(level - px) / a } };
          } catch { return { tf, live: null, trig: null }; }
        }));
        if (!dead) setRows(out);
      } catch { if (!dead) setRows([]); }
    })();
    return () => { dead = true; };
  }, [symbol]);

  const live = rows?.filter((r) => r.live).length ?? 0;
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[13px] font-medium text-white"><Layers size={15} className="text-mint" /> {symbol} on every timeframe</div>
        {rows && <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-semibold", live ? "bg-mint/15 text-mint" : "bg-white/[0.05] text-mute")}>{live ? `${live} live` : "none live"}</span>}
      </div>
      {!rows ? <div className="grid h-24 place-items-center"><Loader2 size={18} className="animate-spin text-mint" /></div> : (
        <div className="mt-3 space-y-1">
          {rows.map((r) => {
            return (
              <Link key={r.tf} href={`/coin/${symbol}?tf=${r.tf}`} className={cn("flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12px] transition hover:bg-white/[0.04]", r.tf === current && "bg-white/[0.04] ring-1 ring-white/[0.08]")}>
                <span className="w-10 font-mono text-[11px] text-mute">{SWING[r.tf].label}</span>
                {r.live ? (
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span className="min-w-0 truncate" title={r.live.name}><span className={cn("font-semibold", r.live.dir === 1 ? "text-bull" : "text-bear")}>{r.live.dir === 1 ? "LONG" : "SHORT"}</span> <span className="text-mint">· {r.live.label.replace(" setup", "")}</span>{r.live.pending && <span className="text-hold"> · limit</span>}{r.live.more > 0 && <span className="text-mute"> +{r.live.more}</span>}</span>
                    <span className="num truncate font-mono text-[11px] text-white/80">{fmtPrice(r.live.entry)} · SL {fmtPrice(r.live.stop)}</span>
                  </span>
                ) : r.trig && r.trig.dir !== 0 ? (
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2 text-mute">
                    <span>{r.trig.dir === 1 ? "long" : "short"} {r.trig.dir === 1 ? "above" : "below"} <span className="num font-mono text-white/80">{fmtPrice(r.trig.level)}</span></span>
                    <span className="font-mono text-[11px]">{r.trig.dist.toFixed(1)} ATR</span>
                  </span>
                ) : <span className="flex-1 text-mute">no setup live — alert set</span>}
              </Link>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[10.5px] leading-snug text-mute">Every strategy that passed the out-of-sample test for this timeframe (breakouts, retests, MACD, Ichimoku, Supertrend, Stoch-RSI, NR7…). 5m / 15m aren&apos;t listed: all 16 strategies lost money there after fees.</p>
    </div>
  );
}
