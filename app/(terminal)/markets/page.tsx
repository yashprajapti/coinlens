"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, BarChart3, Search, Star } from "lucide-react";
import { PageHeader } from "@/components/terminal/Shell";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Price } from "@/components/ui/Price";
import { Spark } from "@/components/ui/Spark";
import { COINS } from "@/lib/coins";
import { useMeta, useTickers } from "@/lib/hooks";
import { getAllTickers, getCandles, type Ticker } from "@/lib/market";
import { useApp } from "@/lib/store";
import { cn, fmtPct, fmtUsd } from "@/lib/utils";

type Sort = "rank" | "price" | "change" | "volume" | "mcap";

export default function Markets() {
  const { watchlist, toggleWatch } = useApp();
  const tickers = useTickers();
  const meta = useMeta();
  const [tab, setTab] = useState<"core" | "all" | "watch">("core");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: Sort; dir: 1 | -1 }>({ k: "rank", dir: 1 });
  const [all, setAll] = useState<Ticker[]>([]);
  const [spark, setSpark] = useState<Record<string, number[]>>({});
  const [limit, setLimit] = useState(60);
  const [sector, setSector] = useState("All");

  const needsAll = tab === "all" || (tab === "watch" && watchlist.some((s) => !COINS.some((c) => c.symbol === s)));
  useEffect(() => { if (needsAll && !all.length) getAllTickers().then(setAll); }, [needsAll, all.length]);
  useEffect(() => {
    let alive = true;
    COINS.forEach((c, i) => setTimeout(() => getCandles(c.symbol, "1h", 72).then((k) => alive && setSpark((s) => ({ ...s, [c.symbol]: k.slice(-72).map((x) => x.close) }))), i * 60));
    return () => { alive = false; };
  }, []);

  const rows = useMemo(() => {
    let list: (Ticker & { rank: number; name: string; sector: string })[] = [];
    if (tab === "all") list = all.map((t, i) => ({ ...t, ...(tickers[t.symbol] ?? {}), rank: meta[t.symbol]?.rank ?? 1000 + i, name: COINS.find((c) => c.symbol === t.symbol)?.name ?? t.symbol, sector: COINS.find((c) => c.symbol === t.symbol)?.sector ?? "Other" }));
    else list = COINS.filter((c) => tab === "core" || watchlist.includes(c.symbol)).map((c, i) => (tickers[c.symbol] ? { ...tickers[c.symbol], rank: meta[c.symbol]?.rank ?? i + 1, name: c.name, sector: c.sector } : null)).filter(Boolean) as any;
    if (tab === "watch") {
      const extra = watchlist.filter((s) => !COINS.some((c) => c.symbol === s));
      if (extra.length && all.length) list.push(...all.filter((t) => extra.includes(t.symbol)).map((t) => ({ ...t, rank: 999, name: t.symbol, sector: "Other" })));
    }
    const s = q.trim().toUpperCase();
    if (s) list = list.filter((r) => r.symbol.includes(s) || r.name.toUpperCase().includes(s));
    if (sector !== "All") list = list.filter((r) => r.sector === sector);
    const key = (r: (typeof list)[number]) => (sort.k === "rank" ? r.rank : sort.k === "price" ? r.price : sort.k === "change" ? r.change24h : sort.k === "volume" ? r.volumeQuote : meta[r.symbol]?.marketCap ?? 0);
    return [...list].sort((a, b) => (key(a) - key(b)) * sort.dir);
  }, [tab, all, tickers, meta, watchlist, q, sort, sector]);

  const th = (k: Sort, label: string, cls = "") => (
    <th className={cn("cursor-pointer select-none px-3 py-3 font-medium", cls)} onClick={() => setSort((s) => ({ k, dir: s.k === k ? ((-s.dir) as 1 | -1) : k === "rank" ? 1 : -1 }))}>
      <span className="inline-flex items-center gap-1">{label}{sort.k === k && <ArrowDownUp size={11} className="text-mint" />}</span>
    </th>
  );

  return (
    <div>
      <PageHeader icon={BarChart3} title="Markets" sub="Live prices for every USDT pair on Binance. Click any coin for its chart and AI setup." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex rounded-xl bg-white/[0.04] p-1">
          {([["core", "Top 32"], ["all", "All coins (400+)"], ["watch", `Watchlist · ${watchlist.length}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); setLimit(60); }} className={cn("tab", tab === k && "tab-on")}>{l}</button>
          ))}
        </div>
        {tab === "core" && (
          <select value={sector} onChange={(e) => setSector(e.target.value)} className="input h-9 w-auto py-1.5 text-xs">
            {["All", ...new Set(COINS.map((c) => c.sector))].map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        <div className="relative lg:ml-auto lg:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search coin…" className="input h-9 pl-9" />
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-white/[0.06] text-left text-xs text-mute">
            <tr>
              <th className="w-10 px-3 py-3" />
              {th("rank", "#", "w-12")}
              <th className="px-3 py-3 font-medium">Coin</th>
              {th("price", "Price", "text-right")}
              {th("change", "24h", "text-right")}
              <th className="px-3 py-3 text-right font-medium">24h range</th>
              {th("volume", "Volume", "text-right")}
              {th("mcap", "Market cap", "text-right")}
              <th className="px-3 py-3 text-right font-medium">3 days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {rows.slice(0, limit).map((r) => {
              const pos = r.high24h > r.low24h ? ((r.price - r.low24h) / (r.high24h - r.low24h)) * 100 : 50;
              return (
                <tr key={r.symbol} className="group transition hover:bg-white/[0.025]">
                  <td className="px-3 py-3">
                    <button onClick={() => toggleWatch(r.symbol)} aria-label="Watch" className="text-mute hover:text-hold"><Star size={15} className={watchlist.includes(r.symbol) ? "fill-hold text-hold" : ""} /></button>
                  </td>
                  <td className="num px-3 py-3 font-mono text-xs text-mute">{r.rank < 999 ? r.rank : "—"}</td>
                  <td className="px-3 py-3">
                    <Link href={`/coin/${r.symbol}`} className="flex items-center gap-3">
                      <CoinIcon symbol={r.symbol} image={meta[r.symbol]?.image} size={28} />
                      <div><div className="font-medium text-white group-hover:text-mint">{r.symbol}</div><div className="text-xs text-mute">{r.name}</div></div>
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-right"><Price value={r.price} className="font-mono text-white" /></td>
                  <td className={cn("num px-3 py-3 text-right font-mono", r.change24h >= 0 ? "text-bull" : "text-bear")}>{fmtPct(r.change24h)}</td>
                  <td className="px-3 py-3">
                    <div className="ml-auto h-1.5 w-28 rounded-full bg-white/[0.07]"><div className="relative h-full rounded-full bg-gradient-to-r from-bear/70 via-hold/70 to-bull/70" style={{ width: "100%" }}><span className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded bg-white" style={{ left: `calc(${Math.max(0, Math.min(100, pos))}% - 2px)` }} /></div></div>
                  </td>
                  <td className="num px-3 py-3 text-right font-mono text-white/80">{fmtUsd(r.volumeQuote)}</td>
                  <td className="num px-3 py-3 text-right font-mono text-white/80">{fmtUsd(meta[r.symbol]?.marketCap)}</td>
                  <td className="px-3 py-2 text-right">{spark[r.symbol] ? <Spark data={spark[r.symbol]} w={110} h={30} className="ml-auto" /> : <span className="text-xs text-mute">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="p-8 text-center text-sm text-mute">{tab === "all" && !all.length ? "Loading every Binance USDT market…" : "No coins match."}</p>}
      </div>
      {rows.length > limit && <button onClick={() => setLimit((l) => l + 80)} className="btn-ghost mx-auto mt-4 flex">Show more ({rows.length - limit} left)</button>}
    </div>
  );
}
