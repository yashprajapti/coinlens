"use client";
import { useFeedStatus } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export function StatusBadge({ className }: { className?: string }) {
  const s = useFeedStatus();
  const live = s === "live";
  return (
    <span
      title={live ? "Streaming real market data from Binance, CoinGecko & RSS feeds" : s === "demo" ? "Live feeds unreachable from this network — showing a realistic simulated feed" : "Connecting to market feeds…"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.16em]",
        live ? "border-bull/30 bg-bull/10 text-bull" : s === "demo" ? "border-hold/30 bg-hold/10 text-hold" : "border-white/10 bg-white/5 text-mute",
        className
      )}
    >
      <span className="relative flex h-1.5 w-1.5">
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bull opacity-70" />}
        <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", live ? "bg-bull" : s === "demo" ? "bg-hold" : "bg-mute")} />
      </span>
      {live ? "Live" : s === "demo" ? "Demo feed" : "Connecting"}
    </span>
  );
}
