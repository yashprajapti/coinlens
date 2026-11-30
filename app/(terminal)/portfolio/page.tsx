"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Trash2, Wallet, X } from "lucide-react";
import { PageHeader } from "@/components/terminal/Shell";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Spark } from "@/components/ui/Spark";
import { toast } from "@/components/ui/Toast";
import { COINS, resolveCoin } from "@/lib/coins";
import { useTickers } from "@/lib/hooks";
import { getAllTickers } from "@/lib/market";
import { START_BALANCE, useApp } from "@/lib/store";
import { cn, fmtPrice, timeAgo } from "@/lib/utils";

const usd = (x: number) => `${x >= 0 ? "" : "-"}${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Portfolio() {
  const { trades, balance, closeTrade, deleteTrade, resetPaper, limits } = useApp();
  const tickers = useTickers();
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [newSym, setNewSym] = useState("");
  const open = trades.filter((t) => t.status === "open");
  const closed = trades.filter((t) => t.status === "closed").sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));

  useEffect(() => {
    if (open.some((t) => !tickers[t.symbol])) getAllTickers().then((all) => setExtra(Object.fromEntries(all.map((t) => [t.symbol, t.price]))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open.length]);
  const px = (s: string) => tickers[s]?.price ?? extra[s];

  const rows = open.map((t) => {
    const p = px(t.symbol) ?? t.entry;
    const pnl = (t.side === "LONG" ? 1 : -1) * (p - t.entry) * t.qty; // TP1 profit is already in the balance
    return { t, p, pnl, roe: (pnl / t.margin) * 100 };
  });
  const openPnl = rows.reduce((s, r) => s + r.pnl, 0);
  const margin = open.reduce((s, t) => s + t.margin, 0);
  const equity = balance + margin + openPnl;
  const realized = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0).length;
  const curve = useMemo(() => {
    let e = START_BALANCE;
    return [START_BALANCE, ...[...closed].reverse().map((t) => (e += t.pnl ?? 0))];
  }, [closed]);
  const ai = closed.filter((t) => t.source === "ai");
  // judge the engine only on trades that were allowed to finish by the plan (stop / TP1 / TP2), not on manual exits
  const byPlan = ai.filter((t) => !/manual/i.test(t.reason ?? ""));
  const aiWin = byPlan.filter((t) => (t.pnl ?? 0) > 0).length;
  const manualAi = ai.length - byPlan.length;

  const newTrade = () => {
    const s = newSym.trim().toUpperCase();
    if (!s || !resolveCoin(s)) return toast("Pick a coin", "e.g. BTC, ETH, SOL", "error");
    const p = px(s);
    if (!p) return getAllTickers().then((all) => { const t = all.find((x) => x.symbol === s); if (t) openTradeTicket({ symbol: s, side: "LONG", entry: t.price, source: "manual" }); else toast("No USDT market for " + s, undefined, "error"); });
    openTradeTicket({ symbol: s, side: "LONG", entry: p, source: "manual" });
  };

  return (
    <div>
      <PageHeader
        icon={Wallet}
        title="Paper trading"
        sub="Practise the AI's setups with virtual USDT, run exactly like the tested plan: stop-loss, 50% booked at TP1 with the stop moved to entry, rest at TP2 — checked on real 1-minute candles, even while the app was closed."
        right={
          <div className="flex gap-2">
            <input list="pcoins" value={newSym} onChange={(e) => setNewSym(e.target.value.toUpperCase())} placeholder="Coin" className="input h-10 w-24 font-mono" />
            <datalist id="pcoins">{COINS.map((c) => <option key={c.symbol} value={c.symbol} />)}</datalist>
            <button onClick={newTrade} className="btn-primary h-10"><Plus size={15} /> New trade</button>
            <button onClick={() => { if (confirm("Reset paper account to 10,000 USDT and delete all trades?")) { resetPaper(); toast("Paper account reset", "10,000 USDT"); } }} className="btn-ghost h-10" title="Reset"><RotateCcw size={15} /></button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-start justify-between">
            <div>
              <div className="label">Equity</div>
              <div className="num mt-1 text-3xl font-semibold text-white">{usd(equity)} <span className="text-base text-mute">USDT</span></div>
              <div className={cn("num mt-1 font-mono text-sm", equity >= START_BALANCE ? "text-bull" : "text-bear")}>{(((equity - START_BALANCE) / START_BALANCE) * 100).toFixed(2)}% since start</div>
            </div>
            <Spark data={curve.length > 1 ? curve : [START_BALANCE, equity]} w={200} h={64} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
            <div><div className="text-mute">Available</div><div className="num font-mono text-white">{usd(balance)}</div></div>
            <div><div className="text-mute">In margin</div><div className="num font-mono text-white">{usd(margin)}</div></div>
            <div><div className="text-mute">Open PnL</div><div className={cn("num font-mono", openPnl >= 0 ? "text-bull" : "text-bear")}>{openPnl >= 0 ? "+" : ""}{usd(openPnl)}</div></div>
          </div>
        </div>
        <div className="card p-5">
          <div className="label">Realised PnL</div>
          <div className={cn("num mt-1 text-2xl font-semibold", realized >= 0 ? "text-bull" : "text-bear")}>{realized >= 0 ? "+" : ""}{usd(realized)}</div>
          <div className="mt-1 text-xs text-mute">{closed.length} closed · {closed.length ? Math.round((wins / closed.length) * 100) : 0}% win rate</div>
        </div>
        <div className="card p-5">
          <div className="label">AI setups · followed to plan</div>
          <div className="num mt-1 text-2xl font-semibold text-white">{byPlan.length ? `${Math.round((aiWin / byPlan.length) * 100)}%` : "—"}</div>
          <div className="mt-1 text-xs text-mute">{byPlan.length} closed by stop / TP{manualAi ? ` · ${manualAi} closed manually (not counted)` : ""} · {open.length}/{Number.isFinite(limits.openTrades) ? limits.openTrades : "∞"} open slots</div>
        </div>
      </div>

      <div className="card mt-6 overflow-x-auto">
        <div className="flex items-center justify-between px-5 pt-4"><h2 className="font-medium text-white">Open positions <span className="text-mute">· {open.length}</span></h2></div>
        <table className="mt-2 w-full min-w-[880px] text-sm">
          <thead className="border-b border-white/[0.06] text-left text-xs text-mute">
            <tr><th className="px-5 py-3 font-medium">Market</th><th className="px-3 py-3 font-medium">Side</th><th className="px-3 py-3 text-right font-medium">Size</th><th className="px-3 py-3 text-right font-medium">Entry</th><th className="px-3 py-3 text-right font-medium">Mark</th><th className="px-3 py-3 text-right font-medium">SL / TP</th><th className="px-3 py-3 text-right font-medium">PnL (ROE)</th><th className="px-3 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {rows.map(({ t, p, pnl, roe }) => (
              <tr key={t.id}>
                <td className="px-5 py-3">
                  <Link href={`/coin/${t.symbol}${t.tf ? `?tf=${t.tf}` : ""}`} className="flex items-center gap-2.5">
                    <CoinIcon symbol={t.symbol} size={26} />
                    <div><div className="font-medium text-white">{t.symbol}/USDT</div><div className="text-[11px] text-mute">{t.leverage}× · {t.source === "ai" ? `AI ${t.confidence ?? ""}%` : "manual"} · {timeAgo(t.openedAt)}</div></div>
                  </Link>
                </td>
                <td className="px-3 py-3"><span className={cn("rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold", t.side === "LONG" ? "bg-bull/15 text-bull" : "bg-bear/15 text-bear")}>{t.side}</span></td>
                <td className="num px-3 py-3 text-right font-mono text-white/85">{fmtPrice(t.qty)}<div className="text-[10.5px] text-mute">{usd(t.margin)} margin</div></td>
                <td className="num px-3 py-3 text-right font-mono text-white">{fmtPrice(t.entry)}</td>
                <td className="num px-3 py-3 text-right font-mono text-white">{fmtPrice(p)}</td>
                <td className="num px-3 py-3 text-right font-mono text-xs"><span className="text-bear">{t.stop ? fmtPrice(t.stop) : "—"}</span> / <span className="text-bull">{t.tp2 ? fmtPrice(t.tp2) : "—"}</span></td>
                <td className={cn("num px-3 py-3 text-right font-mono", pnl >= 0 ? "text-bull" : "text-bear")}>{pnl >= 0 ? "+" : ""}{usd(pnl)}<div className="text-[10.5px]">{roe >= 0 ? "+" : ""}{roe.toFixed(2)}%</div></td>
                <td className="px-3 py-3 text-right">
                  <button onClick={() => { closeTrade(t.id, p, "Closed manually"); toast(`${t.symbol} closed`, `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} USDT`, pnl >= 0 ? "success" : "error"); }} className="chip hover:border-white/30 hover:text-white"><X size={12} /> Close</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!open.length && <p className="p-8 text-center text-sm text-mute">No open positions. Open a coin and press <span className="text-white">Paper trade</span> on its AI setup, or start a manual trade above.</p>}
      </div>

      <div className="card mt-6 overflow-x-auto">
        <div className="px-5 pt-4"><h2 className="font-medium text-white">History <span className="text-mute">· {closed.length}</span></h2></div>
        <table className="mt-2 w-full min-w-[780px] text-sm">
          <thead className="border-b border-white/[0.06] text-left text-xs text-mute">
            <tr><th className="px-5 py-3 font-medium">Market</th><th className="px-3 py-3 font-medium">Side</th><th className="px-3 py-3 text-right font-medium">Entry → Exit</th><th className="px-3 py-3 font-medium">Result</th><th className="px-3 py-3 font-medium">Closed</th><th className="px-3 py-3 text-right font-medium">PnL</th><th className="px-3 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {closed.slice(0, 100).map((t) => (
              <tr key={t.id}>
                <td className="px-5 py-2.5"><div className="flex items-center gap-2"><CoinIcon symbol={t.symbol} size={22} /><span className="text-white">{t.symbol}</span><span className="text-[11px] text-mute">{t.leverage}×</span></div></td>
                <td className="px-3 py-2.5"><span className={cn("font-mono text-[11px] font-semibold", t.side === "LONG" ? "text-bull" : "text-bear")}>{t.side}</span></td>
                <td className="num px-3 py-2.5 text-right font-mono text-xs text-white/85">{fmtPrice(t.entry)} → {fmtPrice(t.exit ?? 0)}</td>
                <td className="px-3 py-2.5 text-xs text-mute">{t.reason}</td>
                <td className="px-3 py-2.5 text-xs text-mute">{t.closedAt ? timeAgo(t.closedAt) : ""}</td>
                <td className={cn("num px-3 py-2.5 text-right font-mono", (t.pnl ?? 0) >= 0 ? "text-bull" : "text-bear")}>{(t.pnl ?? 0) >= 0 ? "+" : ""}{usd(t.pnl ?? 0)}</td>
                <td className="px-3 py-2.5 text-right"><button onClick={() => deleteTrade(t.id)} className="rounded p-1 text-mute hover:text-bear"><Trash2 size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!closed.length && <p className="p-8 text-center text-sm text-mute">Closed trades will appear here.</p>}
      </div>
    </div>
  );
}
