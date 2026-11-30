"use client";
import Link from "next/link";
import { COINS } from "@/lib/coins";
import { useTickers } from "@/lib/hooks";
import { cn, fmtPct, fmtPrice } from "@/lib/utils";

export function TickerTape({ className, speed = "60s" }: { className?: string; speed?: string }) {
  const t = useTickers();
  const items = COINS.slice(0, 24).map((c) => t[c.symbol]).filter(Boolean);
  if (!items.length) return <div className={cn("h-10", className)} />;
  const row = (k: string) => (
    <div className="flex shrink-0 items-center" key={k}>
      {items.map((x) => (
        <Link key={k + x.symbol} href={`/coin/${x.symbol}`} className="flex items-center gap-2 px-5 font-mono text-[12px] text-white/80 transition hover:text-white">
          <span className="font-semibold text-white">{x.symbol}</span>
          <span className="num">${fmtPrice(x.price)}</span>
          <span className={cn("num", x.change24h >= 0 ? "text-bull" : "text-bear")}>{fmtPct(x.change24h)}</span>
        </Link>
      ))}
    </div>
  );
  return (
    <div className={cn("mask-x relative flex h-10 items-center overflow-hidden", className)}>
      <div className="flex w-max animate-ticker hover:[animation-play-state:paused]" style={{ animationDuration: speed }}>
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}
