"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowLeft, CheckCircle2, CircleDot, Loader2, ShieldCheck, Target, Timer, XCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { supabase } from "@/lib/cloud";
import { TIER_STATS } from "@/lib/swing";
import { tierInfo } from "@/lib/allSetups";
import { cn, fmtPrice } from "@/lib/utils";

interface Row { id: string; symbol: string; tf: string; side: "LONG" | "SHORT"; tier: string; entry: number; stop: number; tp1: number; tp2: number; bar_time: string; status: string; result_r: number | null; closed_at: string | null }

const STATUS: Record<string, { label: string; cls: string; Icon: any }> = {
  open: { label: "Open", cls: "text-[#5EC8FF] bg-[#5EC8FF]/10", Icon: CircleDot },
  tp1: { label: "TP1 hit · running", cls: "text-bull bg-bull/10", Icon: Target },
  tp2: { label: "TP2 hit", cls: "text-bull bg-bull/15", Icon: CheckCircle2 },
  be: { label: "TP1 then entry", cls: "text-bull/80 bg-bull/[0.07]", Icon: CheckCircle2 },
  sl: { label: "Stopped", cls: "text-bear bg-bear/10", Icon: XCircle },
  time: { label: "Time exit", cls: "text-hold bg-hold/10", Icon: Timer },
  expired: { label: "Limit not filled", cls: "text-mute bg-white/[0.05]", Icon: Timer },
};

/** Public, un-editable record of every signal the 24/7 scanner has sent — the real results, not a backtest. */
export default function Results() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tf, setTf] = useState<string>("all");
  useEffect(() => {
    if (!supabase) { setRows([]); return; }
    supabase.from("signals").select("*").order("bar_time", { ascending: false }).limit(500).then(({ data }) => setRows((data as Row[]) ?? []));
  }, []);
  const list = useMemo(() => (rows ?? []).filter((r) => tf === "all" || r.tf === tf), [rows, tf]);
  const closed = list.filter((r) => !["open", "tp1", "expired"].includes(r.status));
  const hitTp1 = list.filter((r) => ["tp1", "tp2", "be"].includes(r.status) || (r.status === "time" && (r.result_r ?? 0) > 0));
  const decided = list.filter((r) => r.status !== "open" && r.status !== "expired");
  const totalR = closed.reduce((a, r) => a + (r.result_r ?? 0), 0);
  const first = list.length ? new Date(list[list.length - 1].bar_time) : null;

  return (
    <main className="min-h-screen bg-[#03060D]">
      <header className="border-b border-white/[0.06]">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/?nointro"><Logo /></Link>
          <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-mute hover:text-white"><ArrowLeft size={14} /> Terminal</Link>
        </div>
      </header>
      <div className="container-x py-10">
        <span className="eyebrow"><Activity size={12} /> Live track record</span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Every signal, and what really happened.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-mute">
          The 24/7 scanner stores each validated setup (30m → 1D) the moment its candle closes, then follows it to TP1, TP2, the stop or the time exit. Rows can&apos;t be edited or deleted — this is the live result, not a backtest.
          {first && <> Tracking since <span className="text-white">{first.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>.</>}
        </p>

        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Signals", String(list.length), "text-white"],
            ["Reached TP1", decided.length ? `${Math.round((hitTp1.length / decided.length) * 100)}%` : "—", "text-bull"],
            ["Closed", String(closed.length), "text-white"],
            ["Avg per closed trade", closed.length ? `${totalR / closed.length >= 0 ? "+" : ""}${(totalR / closed.length).toFixed(2)}R` : "—", totalR >= 0 ? "text-bull" : "text-bear"],
            ["Total", closed.length ? `${totalR >= 0 ? "+" : ""}${totalR.toFixed(1)}R` : "—", totalR >= 0 ? "text-bull" : "text-bear"],
          ].map(([a, b, c]) => (
            <div key={a} className="card p-4"><div className="label text-[9.5px]">{a}</div><div className={cn("num mt-1 font-mono text-2xl", c)}>{b}</div></div>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-mute"><ShieldCheck size={13} className="text-mint" /> Expectation from the out-of-sample test on 10 coins: {Object.entries(TIER_STATS).map(([k, t]) => `${k.split(":")[0].toUpperCase()} ${t.label.split(" ")[0].toLowerCase()} ${Math.round(t.win * 100)}%`).join(" · ")} reach TP1. Small samples swing a lot — judge after 50+ closed trades. R = risk per trade, fees included.</p>

        <div className="mt-8 flex gap-1 overflow-x-auto rounded-xl bg-white/[0.04] p-1 sm:w-fit">
          {(["all", "30m", "1h", "2h", "4h", "6h", "12h", "1d"]).map((k) => <button key={k} onClick={() => setTf(k)} className={cn("tab", tf === k && "tab-on")}>{k === "all" ? "All" : k.toUpperCase()}</button>)}
        </div>

        <div className="card mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-white/[0.06] text-left font-mono text-[10.5px] uppercase tracking-wider text-mute">
              <th className="px-4 py-3">Signal</th><th className="px-3 py-3">Setup</th><th className="px-3 py-3">Entry</th><th className="px-3 py-3">Stop</th><th className="px-3 py-3">TP1 / TP2</th><th className="px-3 py-3">Status</th><th className="px-4 py-3 text-right">Result</th>
            </tr></thead>
            <tbody>
              {list.map((r) => {
                const S = STATUS[r.status] ?? STATUS.open;
                return (
                  <tr key={r.id} className="border-b border-white/[0.04] last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/coin/${r.symbol}?tf=${r.tf}`} className="flex items-center gap-2.5">
                        <CoinIcon symbol={r.symbol} size={24} />
                        <div><div className="font-medium text-white">{r.symbol} <span className={r.side === "LONG" ? "text-bull" : "text-bear"}>{r.side}</span></div><div className="font-mono text-[11px] text-mute">{r.tf.toUpperCase()} · {new Date(r.bar_time).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div></div>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-[12px] text-white/80">{tierInfo(r.tf, r.tier).label}</td>
                    <td className="num px-3 py-3 font-mono text-[12.5px] text-white">{fmtPrice(r.entry)}</td>
                    <td className="num px-3 py-3 font-mono text-[12.5px] text-bear">{fmtPrice(r.stop)}</td>
                    <td className="num px-3 py-3 font-mono text-[12.5px] text-bull">{fmtPrice(r.tp1)} / {fmtPrice(r.tp2)}</td>
                    <td className="px-3 py-3"><span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium", S.cls)}><S.Icon size={12} />{S.label}</span></td>
                    <td className={cn("num px-4 py-3 text-right font-mono", r.result_r == null ? "text-mute" : r.result_r >= 0 ? "text-bull" : "text-bear")}>{r.result_r == null ? "—" : `${r.result_r >= 0 ? "+" : ""}${r.result_r.toFixed(2)}R`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows === null && <div className="grid h-40 place-items-center"><Loader2 className="animate-spin text-mint" /></div>}
          {rows && !list.length && <p className="p-8 text-center text-sm text-mute">{supabase ? "No signals yet — the scanner records each setup when its candle closes. Setups are rare by design." : "Live results need the Supabase connection."}</p>}
        </div>
      </div>
    </main>
  );
}
