"use client";
import { useState } from "react";
import { getCoin } from "@/lib/coins";
import { cn } from "@/lib/utils";

export function CoinIcon({ symbol, image, size = 28, className }: { symbol: string; image?: string; size?: number; className?: string }) {
  const [err, setErr] = useState(false);
  const coin = getCoin(symbol);
  const color = coin?.color ?? "#2EF2C8";
  if (image && !err)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={image} alt={symbol} width={size} height={size} onError={() => setErr(true)} className={cn("shrink-0 rounded-full bg-white/5", className)} style={{ width: size, height: size }} />;
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full font-mono font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: `radial-gradient(circle at 30% 25%, ${color}, ${color}55 70%)`, boxShadow: `0 0 0 1px ${color}55 inset` }}
    >
      {symbol.slice(0, symbol.length > 4 ? 3 : symbol.length <= 3 ? symbol.length : 2)}
    </span>
  );
}
