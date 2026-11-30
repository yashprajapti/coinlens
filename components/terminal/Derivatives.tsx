"use client";

import { useEffect, useState } from "react";
import { Flame, Info } from "lucide-react";
import { getDerivatives, type Derivatives } from "@/lib/market";
import { cn, fmtPrice } from "@/lib/utils";

const big = (x: number) => (x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x).toLocaleString()}`);

/** Futures positioning: funding, open interest, long/short crowding and estimated liquidation zones */
export function DerivativesPanel({ symbol, price }: { symbol: string; price?: number }) {
  const [d, setD] = useState<Derivatives | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () => getDerivatives(symbol).then((x) => !dead && setD(x)).catch(() => {});
    load();
    const iv = setInterval(load, 60_000);
    return () => { dead = true; clearInterval(iv); };
  }, [symbol]);
  if (!d) return <div className="card skeleton h-60" />;
  const px = price || d.price;
  const fr = d.funding ?? 0;
  const reads: [string, "bull" | "bear" | "hold"][] = [];
  if (d.funding !== null) reads.push(fr > 0.0003 ? ["Funding is hot — longs are paying a lot. Breakout longs can get squeezed; don't chase.", "hold"] : fr < -0.0001 ? ["Negative funding — shorts are crowded. Sharp short-squeezes up are possible.", "bull"] : ["Funding is normal — no crowding extreme.", "hold"]);
  if (d.oiChange24h !== null) reads.push(d.oiChange24h > 5 ? ["Open interest up " + d.oiChange24h.toFixed(1) + "% in 24h — new money is entering; moves can extend (and liquidate hard).", "hold"] : d.oiChange24h < -5 ? ["Open interest down " + Math.abs(d.oiChange24h).toFixed(1) + "% — positions are closing; the move is losing fuel.", "hold"] : ["Open interest is steady.", "hold"]);
  if (d.longShort !== null) reads.push(d.longShort > 2 ? [`${d.longShort.toFixed(2)} accounts long per short — the crowd is heavily long (contrarian caution).`, "bear"] : d.longShort < 0.8 ? [`Crowd leans short (${d.longShort.toFixed(2)}) — fuel for a squeeze up.`, "bull"] : [`Long/short accounts balanced (${d.longShort.toFixed(2)}).`, "hold"]);
  if (d.takerBuySell !== null) reads.push(d.takerBuySell > 1.08 ? ["Aggressive buyers dominate the last 24h of taker volume.", "bull"] : d.takerBuySell < 0.92 ? ["Aggressive sellers dominate the last 24h of taker volume.", "bear"] : ["Taker buying and selling are balanced.", "hold"]);
  const levs = [100, 50, 25, 10];
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-medium text-white"><Flame size={15} className="text-hold" /> Derivatives & liquidations</h3>
        <span className="font-mono text-[10px] text-mute">{d.source === "live" ? "Binance futures · live" : "demo"}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {[
          ["Funding (8h)", d.funding !== null ? `${(fr * 100).toFixed(4)}%` : "—", fr > 0.0003 ? "text-hold" : fr < 0 ? "text-bull" : "text-white"],
          ["Open interest", d.oiUsd ? big(d.oiUsd) : "—", "text-white"],
          ["OI 24h", d.oiChange24h !== null ? `${d.oiChange24h >= 0 ? "+" : ""}${d.oiChange24h.toFixed(1)}%` : "—", (d.oiChange24h ?? 0) >= 0 ? "text-bull" : "text-bear"],
          ["Long / short (accounts)", d.longShort !== null ? d.longShort.toFixed(2) : "—", "text-white"],
          ["Top traders L/S", d.topLongShort !== null ? d.topLongShort.toFixed(2) : "—", "text-white"],
          ["Taker buy / sell (24h)", d.takerBuySell !== null ? d.takerBuySell.toFixed(2) : "—", (d.takerBuySell ?? 1) >= 1 ? "text-bull" : "text-bear"],
        ].map(([a, b, c]) => (
          <div key={a} className="rounded-lg bg-white/[0.03] px-3 py-2"><div className="label text-[9px]">{a}</div><div className={cn("num mt-0.5 font-mono text-[13px]", c)}>{b}</div></div>
        ))}
      </div>
      <div className="mt-4 label text-[9.5px]">Estimated liquidation zones</div>
      <div className="mt-2 space-y-1">
        {levs.map((l) => {
          const up = px * (1 + 1 / l), dn = px * (1 - 1 / l);
          return (
            <div key={l} className="grid grid-cols-[42px_1fr_1fr] items-center gap-2 font-mono text-[11.5px]">
              <span className="text-mute">{l}×</span>
              <span className="rounded bg-bull/[0.07] px-2 py-0.5 text-bull/90">longs ↓ {fmtPrice(dn)}</span>
              <span className="rounded bg-bear/[0.07] px-2 py-0.5 text-right text-bear/90">shorts ↑ {fmtPrice(up)}</span>
            </div>
          );
        })}
      </div>
      <ul className="mt-4 space-y-1.5">
        {reads.map(([t, k]) => <li key={t} className="flex gap-2 text-[12.5px] leading-snug text-white/85"><span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", k === "bull" ? "bg-bull" : k === "bear" ? "bg-bear" : "bg-hold")} />{t}</li>)}
      </ul>
      <p className="mt-3 flex gap-1.5 text-[10.5px] text-mute"><Info size={11} className="mt-0.5 shrink-0" />Context only — not part of the trade signal until it passes the same multi-coin test. Liquidation zones are estimates from common leverage levels.</p>
    </div>
  );
}
