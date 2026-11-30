"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, CircleDot, FlaskConical, Loader2, Play, ShieldCheck, Timer, XCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { RESEARCH_END, type ProofTrade } from "@/lib/proof";
import { runProof, topSymbols } from "@/lib/proofRunner";
import { cn, fmtPrice } from "@/lib/utils";

const UNIVERSES = [["10", "Top 10"], ["30", "Top 30"], ["60", "Top 60"]] as const;
const CACHE = "coinlens:proof:v1";
const fmtR = (r: number) => `${r >= 0 ? "+" : ""}${r.toFixed(2)}R`;

/** Public, live forward test: every CoinLens setup since the research ended, on real candles. */
export default function Proof() {
  const [uni, setUni] = useState<"10" | "30" | "60">("30");
  const [trades, setTrades] = useState<ProofTrade[] | null>(null);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [err, setErr] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const cancel = useRef({ cancelled: false });

  const run = async (u = uni) => {
    cancel.current.cancelled = true; cancel.current = { cancelled: false };
    const me = cancel.current;
    setErr(""); setTrades([]); setProg([0, 1]);
    try {
      const syms = await topSymbols(+u);
      const all = await runProof(syms, (d, t, tr) => { if (!me.cancelled) { setProg([d, t]); setTrades([...tr]); } }, me);
      if (me.cancelled) return;
      setTrades(all); setProg(null); setAt(Date.now());
      try { sessionStorage.setItem(CACHE + u, JSON.stringify({ at: Date.now(), all })); } catch {}
    } catch { setErr("Live market data is unreachable right now — this page only ever uses real exchange candles."); setProg(null); }
  };
  useEffect(() => {
    try { const c = JSON.parse(sessionStorage.getItem(CACHE + uni) || "null"); if (c && Date.now() - c.at < 30 * 60e3) { setTrades(c.all); setAt(c.at); return; } } catch {}
    run(uni);
    return () => { cancel.current.cancelled = true; };
  }, [uni]); // eslint-disable-line react-hooks/exhaustive-deps

  const S = useMemo(() => {
    const t = trades ?? [];
    const closed = t.filter((x) => x.status === "closed"), running = t.filter((x) => x.status === "running");
    const by = new Map<string, { name: string; tf: string; n: number; tp1: number; R: number; run: number }>();
    t.forEach((x) => {
      const k = x.name; const g = by.get(k) ?? { name: x.name, tf: x.tf, n: 0, tp1: 0, R: 0, run: 0 };
      if (x.status === "closed") { g.n++; g.R += x.r; if (x.tp1) g.tp1++; } else if (x.status === "running") g.run++;
      by.set(k, g);
    });
    const R = closed.reduce((a, x) => a + x.r, 0);
    return {
      closed, running, R, tp1: closed.filter((x) => x.tp1).length, green: closed.filter((x) => x.r > 0).length,
      rows: [...by.values()].filter((g) => g.n || g.run).sort((a, b) => b.n - a.n || b.R - a.R),
      recent: [...t].filter((x) => x.status !== "unfilled").sort((a, b) => b.time - a.time).slice(0, 60),
    };
  }, [trades]);
  const days = Math.max(1, Math.round((Date.now() / 1000 - RESEARCH_END) / 86400));

  return (
    <main className="min-h-screen bg-[#03060D]">
      <header className="border-b border-white/[0.06]">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/?nointro"><Logo /></Link>
          <div className="flex items-center gap-4 text-sm"><Link href="/results" className="text-mute hover:text-white">Live results</Link><Link href="/dashboard" className="flex items-center gap-1.5 text-mute hover:text-white"><ArrowLeft size={14} /> Terminal</Link></div>
        </div>
      </header>
      <div className="container-x py-10">
        <span className="eyebrow"><ShieldCheck size={12} /> Live proof · forward test</span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Every setup since the research ended — on real candles.</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-mute">
          All CoinLens rules were built on data up to <span className="text-white">27 Sep 2026</span>. Every signal after that date ({days} days so far) is a trade the engine had never seen. This page fetches live exchange candles in your browser and replays each one with the exact plan — stop-loss, 50% at TP1 with the stop moved to entry, the rest at TP2, the 4H limit entry, fees included. Losses are shown exactly like wins. Nothing here is edited or picked.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">{UNIVERSES.map(([k, l]) => <button key={k} onClick={() => setUni(k)} className={cn("tab", uni === k && "tab-on")}>{l} coins</button>)}</div>
          <button onClick={() => run()} disabled={!!prog} className="btn-ghost h-9 text-[13px]">{prog ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Re-run now</button>
          {prog && <span className="font-mono text-[11.5px] text-mute">testing {prog[0]}/{prog[1]} coin × timeframe pairs…</span>}
          {at && !prog && <span className="font-mono text-[11.5px] text-mute">updated {new Date(at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
        </div>
        {prog && <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full bg-gradient-to-r from-mint to-iris transition-all" style={{ width: `${(prog[0] / prog[1]) * 100}%` }} /></div>}
        {err && <p className="mt-4 rounded-xl border border-bear/30 bg-bear/[0.06] p-3 text-sm text-bear">{err}</p>}

        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Closed trades", String(S.closed.length), "text-white"],
            ["Reached TP1", S.closed.length ? `${Math.round((S.tp1 / S.closed.length) * 100)}%` : "—", "text-bull"],
            ["Closed green", S.closed.length ? `${Math.round((S.green / S.closed.length) * 100)}%` : "—", "text-white"],
            ["Avg per trade", S.closed.length ? fmtR(S.R / S.closed.length) : "—", S.R >= 0 ? "text-bull" : "text-bear"],
            ["Still running", String(S.running.length), "text-[#5EC8FF]"],
          ].map(([a, b, c]) => <div key={a} className="card p-4"><div className="label text-[9.5px]">{a}</div><div className={cn("num mt-1 font-mono text-2xl", c)}>{b}</div></div>)}
        </div>
        <p className="mt-2 text-[11.5px] text-mute">R = risk per trade (+0.20R = risking ₹1,000 made ₹200). With only {days} days of unseen data the sample is small and will swing — judge after 100+ closed trades. Backtest expectation for comparison: roughly 56–66% reach TP1, +0.05R to +0.24R per trade depending on the setup.</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="card overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3 text-sm font-medium text-white"><FlaskConical size={15} className="text-mint" /> By setup</div>
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-wider text-mute"><th className="px-4 py-2">Setup</th><th className="px-3 py-2 text-right">Closed</th><th className="px-3 py-2 text-right">TP1</th><th className="px-3 py-2 text-right">Avg</th><th className="px-3 py-2 text-right">Total</th><th className="px-4 py-2 text-right">Running</th></tr></thead>
              <tbody>
                {S.rows.map((g) => (
                  <tr key={g.name} className="border-t border-white/[0.04]">
                    <td className="px-4 py-2.5 text-white/90">{g.name}</td>
                    <td className="num px-3 py-2.5 text-right font-mono text-white/80">{g.n}</td>
                    <td className="num px-3 py-2.5 text-right font-mono text-bull">{g.n ? `${Math.round((g.tp1 / g.n) * 100)}%` : "—"}</td>
                    <td className={cn("num px-3 py-2.5 text-right font-mono", g.R >= 0 ? "text-bull" : "text-bear")}>{g.n ? fmtR(g.R / g.n) : "—"}</td>
                    <td className={cn("num px-3 py-2.5 text-right font-mono", g.R >= 0 ? "text-bull" : "text-bear")}>{g.n ? fmtR(g.R) : "—"}</td>
                    <td className="num px-4 py-2.5 text-right font-mono text-[#5EC8FF]">{g.run || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {trades && !S.rows.length && !prog && <p className="p-6 text-center text-sm text-mute">No setups have fired since the research ended for this coin list yet.</p>}
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-white/[0.06] px-4 py-3 text-sm font-medium text-white">Latest signals</div>
            <div className="max-h-[560px] divide-y divide-white/[0.04] overflow-y-auto">
              {S.recent.map((x, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-[12.5px]">
                  <CoinIcon symbol={x.symbol} size={22} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-white"><b>{x.symbol}</b> <span className={x.dir === 1 ? "text-bull" : "text-bear"}>{x.dir === 1 ? "LONG" : "SHORT"}</span> <span className="text-mute">· {x.name}</span></div>
                    <div className="font-mono text-[10.5px] text-mute">{new Date(x.time * 1000).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · entry {fmtPrice(x.entry)} · SL {fmtPrice(x.stop)}</div>
                  </div>
                  <span className={cn("flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]", x.status === "running" ? "bg-[#5EC8FF]/10 text-[#5EC8FF]" : x.r > 0 ? "bg-bull/10 text-bull" : "bg-bear/10 text-bear")}>
                    {x.status === "running" ? <CircleDot size={11} /> : x.r > 0 ? <CheckCircle2 size={11} /> : x.outcome === "time" ? <Timer size={11} /> : <XCircle size={11} />}
                    {x.status === "running" ? x.outcome : x.outcome === "tp2" ? "TP2" : x.outcome === "tp1" ? "TP1 → entry" : x.outcome === "sl" ? "Stopped" : "Time exit"}
                  </span>
                  <span className={cn("num w-16 text-right font-mono", x.r >= 0 ? "text-bull" : "text-bear")}>{fmtR(x.r)}</span>
                </div>
              ))}
              {!trades?.length && prog && <div className="grid h-40 place-items-center"><Loader2 className="animate-spin text-mint" /></div>}
            </div>
          </div>
        </div>
        <p className="mt-6 max-w-3xl text-[11.5px] leading-relaxed text-mute">How it works: candles come straight from Binance in your browser; signals are computed with the same code the terminal uses; each setup takes one trade at a time per coin. 4H breakouts enter on a limit halfway back to the stop — if it never fills, the row shows &ldquo;limit not filled&rdquo; and no trade is counted. Past results don&apos;t guarantee future ones. Analysis, not financial advice.</p>
      </div>
    </main>
  );
}
