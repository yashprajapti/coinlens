"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Crown, Loader2, RefreshCw, ScanSearch, Sparkles, Wallet } from "lucide-react";
import { getCached } from "@/lib/analysisCache";
import { PageHeader } from "@/components/terminal/Shell";
import { ActionBadge } from "@/components/terminal/Verdict";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Spark } from "@/components/ui/Spark";
import { COINS, TIMEFRAMES, type Timeframe } from "@/lib/coins";
import { LANES } from "@/lib/engine";
import { useMeta } from "@/lib/hooks";
import { getAllTickers } from "@/lib/market";
import { useApp } from "@/lib/store";
import { useScan } from "@/lib/useScan";
import { cn, fmtPrice } from "@/lib/utils";

type Universe = "core" | "watch" | "top100";

export default function Signals() {
  const { settings, watchlist, user } = useApp();
  const meta = useMeta();
  const [tf, setTf] = useState<Timeframe>(settings.defaultTf);
  const [uni, setUni] = useState<Universe>("core");
  const [filter, setFilter] = useState<"ALL" | "LONG" | "SHORT" | "WAIT">("ALL");
  const [minConf, setMinConf] = useState(0);
  const [top100, setTop100] = useState<string[]>([]);
  const pro = user?.plan !== "Free";

  useEffect(() => { if (uni === "top100" && !top100.length) getAllTickers().then((all) => setTop100(all.slice(0, 100).map((t) => t.symbol))); }, [uni, top100.length]);
  const symbols = useMemo(() => (uni === "core" ? COINS.map((c) => c.symbol) : uni === "watch" ? watchlist : top100), [uni, watchlist, top100]);
  const { rows, running, progress, rescan } = useScan(symbols, tf, symbols.length > 0 && (uni !== "top100" || pro));

  const list = Object.values(rows)
    .filter((r) => (filter === "ALL" || r.action === filter) && (minConf === 0 || (r.action !== "WAIT" && (minConf < 2 || r.strength?.startsWith("Strong")))))
    .sort((a, b) => (a.action === "WAIT" ? 1 : 0) - (b.action === "WAIT" ? 1 : 0) || b.confidence - a.confidence || (a.watch?.distAtr ?? 99) - (b.watch?.distAtr ?? 99));
  const counts = { LONG: 0, SHORT: 0, WAIT: 0 } as Record<string, number>;
  Object.values(rows).forEach((r) => counts[r.action]++);

  return (
    <div>
      <PageHeader
        icon={ScanSearch}
        title="Signal scanner"
        sub="Runs the engine on every coin and ranks the cleanest setups. WAIT rows still show which way the chart leans. Exact entry, stop-loss and targets cost 1 credit per coin."
        right={<button onClick={rescan} disabled={running} className="btn-ghost">{running ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Rescan</button>}
      />
      <div className="card mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <div className="flex rounded-xl bg-white/[0.04] p-1">
          {TIMEFRAMES.map((x) => <button key={x.id} onClick={() => setTf(x.id)} className={cn("tab", tf === x.id && "tab-on")}>{x.label}</button>)}
        </div>
        <div className="flex rounded-xl bg-white/[0.04] p-1">
          {([["core", "Top 32"], ["watch", "Watchlist"], ["top100", "Top 100 by volume"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setUni(k)} className={cn("tab flex items-center gap-1", uni === k && "tab-on")}>{l}{k === "top100" && !pro && <Crown size={11} className="text-hold" />}</button>
          ))}
        </div>
        <div className="flex rounded-xl bg-white/[0.04] p-1">
          {(["ALL", "LONG", "SHORT", "WAIT"] as const).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("tab font-mono", filter === k && "tab-on")}>{k}{k !== "ALL" && <span className="ml-1 text-mute">{counts[k]}</span>}</button>
          ))}
        </div>
        <div className="flex rounded-xl bg-white/[0.04] p-1 lg:ml-auto">
          {([[0, "Everything"], [1, "Live setups"], [2, "Strong only"]] as const).map(([k, l]) => <button key={k} onClick={() => setMinConf(k)} className={cn("tab", minConf === k && "tab-on")}>{l}</button>)}
        </div>
      </div>

      {running && (
        <div className="mb-4 h-1 overflow-hidden rounded-full bg-white/[0.05]">
          <motion.div className="h-full bg-gradient-to-r from-mint to-iris" animate={{ width: `${progress * 100}%` }} />
        </div>
      )}

      {uni === "top100" && !pro ? (
        <div className="card p-10 text-center">
          <Crown className="mx-auto text-hold" />
          <h3 className="mt-3 text-lg font-medium text-white">Full-market scanning is a Pro feature</h3>
          <p className="mt-1 text-sm text-mute">Scan the 100 most-traded coins at once. Top 32 and watchlist scans stay free.</p>
          <Link href="/settings?tab=plan" className="btn-primary mt-5">Upgrade</Link>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="border-b border-white/[0.06] text-left text-xs text-mute">
              <tr>
                <th className="px-4 py-3 font-medium">Coin</th>
                <th className="px-3 py-3 font-medium">Verdict</th>
                <th className="px-3 py-3 font-medium">Confidence</th>
                <th className="px-3 py-3 font-medium">Lanes</th>
                <th className="px-3 py-3 text-right font-medium">Entry</th>
                <th className="px-3 py-3 text-right font-medium">Stop</th>
                <th className="px-3 py-3 text-right font-medium">TP2</th>
                <th className="px-3 py-3 font-medium">Votes</th>
                <th className="px-3 py-3 font-medium">Trend</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {list.map((r) => (
                <tr key={r.symbol} className="group transition hover:bg-white/[0.025]">
                  <td className="px-4 py-3">
                    <Link href={`/coin/${r.symbol}?tf=${tf}`} className="flex items-center gap-3">
                      <CoinIcon symbol={r.symbol} image={meta[r.symbol]?.image} size={28} />
                      <div><div className="font-medium text-white group-hover:text-mint">{r.symbol}</div><div className="num font-mono text-xs text-mute">${fmtPrice(r.price)}</div></div>
                    </Link>
                  </td>
                  <td className="px-3 py-3"><ActionBadge action={r.action} size="sm" /><div className={cn("mt-1 max-w-[190px] truncate text-[10.5px]", r.action === "WAIT" && r.lean === 1 ? "text-bull/80" : r.action === "WAIT" && r.lean === -1 ? "text-bear/80" : "text-mute")}>{r.setup && r.action !== "WAIT" ? r.setup : r.leanLabel ?? r.regime}</div></td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      {r.action !== "WAIT" && r.strength ? (
                        <span className={cn("rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold", r.strength.startsWith("Strong") ? "bg-mint/15 text-mint" : "bg-white/10 text-white/80")}>{r.strength.replace(" setup", "").toUpperCase()} · {Math.round((r.hit ?? 0) * 100)}% tested</span>
                      ) : r.watch && r.watch.dir !== 0 ? (
                        <span className="font-mono text-[11px] text-mute">{r.watch.dir === 1 ? "long" : "short"} trigger {r.watch.distAtr.toFixed(1)} ATR away</span>
                      ) : <span className="font-mono text-[11px] text-mute">trend mixed</span>}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-1">
                      {r.lanes.map((l) => (
                        <span key={l.lane} title={`${LANES.find((x) => x.id === l.lane)?.label}: ${l.score.toFixed(2)}`} className="h-4 w-2.5 rounded-sm" style={{ background: l.score > 0.05 ? `rgba(47,227,154,${0.25 + Math.min(0.75, l.score * 1.5)})` : l.score < -0.05 ? `rgba(255,77,109,${0.25 + Math.min(0.75, -l.score * 1.5)})` : "rgba(255,255,255,.1)" }} />
                      ))}
                    </div>
                  </td>
                  {(() => {
                    const cached = user ? getCached(user.id, r.symbol, tf) : null;
                    const L = cached?.verdict.levels;
                    if (L) return (<>
                      <td className="num px-3 py-3 text-right font-mono text-white">{fmtPrice(L.entry)}</td>
                      <td className="num px-3 py-3 text-right font-mono text-bear">{fmtPrice(L.stop)}</td>
                      <td className="num px-3 py-3 text-right font-mono text-bull">{fmtPrice(L.tp2)}</td>
                    </>);
                    return (
                      <td colSpan={3} className="px-3 py-3 text-right">
                        {r.action !== "WAIT" ? <Link href={`/coin/${r.symbol}?tf=${tf}&analyse=1`} className="chip border-mint/30 text-mint hover:bg-mint/10"><Sparkles size={11} /> Get entry · SL · TP <span className="text-mute">1 credit</span></Link> : <span className="text-xs text-mute">—</span>}
                      </td>
                    );
                  })()}
                  <td className="px-3 py-3 font-mono text-xs"><span className="text-bull">{r.bull}▲</span> <span className="text-bear">{r.bear}▼</span></td>
                  <td className="px-3 py-2"><Spark data={r.spark} w={90} h={26} /></td>
                  <td className="px-3 py-3 text-right">
                    {(() => {
                      const L = user ? getCached(user.id, r.symbol, tf)?.verdict.levels : null;
                      return L ? (
                        <button onClick={() => openTradeTicket({ symbol: r.symbol, side: r.action as "LONG" | "SHORT", entry: r.price, stop: L.stop, tp1: L.tp1, tp2: L.tp2, tp3: L.tp3, tf, confidence: r.confidence, source: "ai" })} className="chip hover:border-mint/40 hover:text-white">
                          <Wallet size={12} /> Trade
                        </button>
                      ) : null;
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="p-10 text-center text-sm text-mute">{running ? "Scanning the market…" : symbols.length ? "No coins match these filters." : "Your watchlist is empty — star coins in Markets."}</p>}
        </div>
      )}
    </div>
  );
}
