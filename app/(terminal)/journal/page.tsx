"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BookOpenCheck, CalendarDays, GraduationCap, ChevronLeft, ChevronRight, Loader2, RefreshCw, Trash2, Wallet } from "lucide-react";
import { PageHeader } from "@/components/terminal/Shell";
import { ActionBadge } from "@/components/terminal/Verdict";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { toast } from "@/components/ui/Toast";
import { useTickers } from "@/lib/hooks";
import { resolveSetups } from "@/lib/journal";
import { coachReport } from "@/lib/coach";
import { useApp, type Setup } from "@/lib/store";
import { cn, fmtPrice, timeAgo } from "@/lib/utils";

const STATUS: Record<Setup["status"], [string, string]> = {
  open: ["Open", "bg-white/10 text-white/80"],
  tp1: ["TP1 hit", "bg-bull/15 text-bull"],
  tp2: ["TP2 hit", "bg-bull/20 text-bull"],
  tp3: ["TP3 hit", "bg-bull/25 text-bull"],
  sl: ["Stopped", "bg-bear/15 text-bear"],
  expired: ["Expired", "bg-hold/15 text-hold"],
};

export default function JournalPage() {
  const [tab, setTab] = useState<"daily" | "setups" | "coach">("daily");
  return (
    <div>
      <div className="mb-5 flex rounded-xl bg-white/[0.04] p-1 sm:inline-flex">
        <button onClick={() => setTab("daily")} className={cn("tab flex items-center gap-1.5", tab === "daily" && "tab-on")}><CalendarDays size={13} /> Trading journal</button>
        <button onClick={() => setTab("setups")} className={cn("tab flex items-center gap-1.5", tab === "setups" && "tab-on")}><BookOpenCheck size={13} /> AI setup tracker</button>
        <button onClick={() => setTab("coach")} className={cn("tab flex items-center gap-1.5", tab === "coach" && "tab-on")}><GraduationCap size={13} /> AI coach</button>
      </div>
      {tab === "daily" ? <DailyJournal /> : tab === "coach" ? <Coach /> : <Journal />}
    </div>
  );
}

function Coach() {
  const { trades, settings } = useApp();
  const [days, setDays] = useState(30);
  const r = useMemo(() => coachReport(trades, settings.journal || {}, days), [trades, settings.journal, days]);
  const gcol = r.grade === "A" ? "text-bull" : r.grade === "B" ? "text-mint" : r.grade === "C" ? "text-hold" : "text-bear";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-white"><GraduationCap className="text-mint" size={20} /> Your trading coach</h2>
          <p className="text-sm text-mute">Reads your own paper trades and journal, finds the habits that cost money — every point shows its evidence.</p>
        </div>
        <div className="flex rounded-xl bg-white/[0.04] p-1">{[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} className={cn("tab", days === d && "tab-on")}>{d} days</button>)}</div>
      </div>
      {!r.trades ? (
        <div className="card p-10 text-center"><p className="text-white">No closed trades in the {r.period} yet.</p><p className="mt-1 text-sm text-mute">Paper-trade a few setups and the coach will review them here.</p></div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="card flex items-center gap-4 p-4 lg:col-span-1"><div className={cn("font-mono text-5xl font-bold", gcol)}>{r.grade}</div><div><div className="label text-[9.5px]">Discipline</div><div className="num font-mono text-lg text-white">{r.score}/100</div></div></div>
            {[["Trades", String(r.trades), "text-white"], ["Winners", `${Math.round(r.winRate * 100)}%`, "text-white"], ["Net P&L", `${r.net >= 0 ? "+" : ""}${r.net.toFixed(2)}`, r.net >= 0 ? "text-bull" : "text-bear"], ["Profit factor", r.pf === null ? "∞" : r.pf.toFixed(2), (r.pf ?? 2) >= 1 ? "text-bull" : "text-bear"]].map(([a, b, c]) => (
              <div key={a} className="card p-4"><div className="label text-[9.5px]">{a}</div><div className={cn("num mt-1 font-mono text-xl", c)}>{b}</div></div>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="card p-5">
              <div className="label">What to fix — biggest money leak first</div>
              <div className="mt-3 space-y-3">
                {r.findings.filter((x) => x.kind === "fix").map((x, i) => (
                  <div key={x.title} className="rounded-xl bg-bear/[0.05] p-3.5 ring-1 ring-bear/15">
                    <div className="flex items-center gap-2 text-sm font-medium text-white"><span className="grid h-5 w-5 place-items-center rounded-full bg-bear/20 font-mono text-[11px] text-bear">{i + 1}</span>{x.title}</div>
                    <div className="mt-1 text-[12.5px] text-mute">{x.evidence}</div>
                    <div className="mt-1.5 text-[12.5px] text-white/90">→ {x.action}</div>
                  </div>
                ))}
                {!r.findings.some((x) => x.kind === "fix") && <p className="text-sm text-mute">No costly habit found in this period. 👏</p>}
                {r.findings.filter((x) => x.kind === "keep").map((x) => (
                  <div key={x.title} className="rounded-xl bg-bull/[0.05] p-3.5 ring-1 ring-bull/15">
                    <div className="text-sm font-medium text-white">✓ {x.title}</div>
                    <div className="mt-1 text-[12.5px] text-mute">{x.evidence} {x.action}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-5">
              <div className="card p-5">
                <div className="label">Your plan for next week</div>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] text-white/90">{r.plan.map((p) => <li key={p}>{p}</li>)}</ol>
              </div>
              <div className="card p-5">
                <div className="label">Where the money came from</div>
                <div className="mt-3 space-y-2 text-[13px]">
                  {[...r.bySource.map((x) => [x.label, x] as const), ...r.byTf.map((x) => [`${x.tf.toUpperCase()} trades`, x] as const)].map(([l, x]) => (
                    <div key={l} className="flex items-center justify-between"><span className="text-white/85">{l} <span className="text-mute">· {x.n} · {Math.round(x.win * 100)}%</span></span><span className={cn("font-mono", x.pnl >= 0 ? "text-bull" : "text-bear")}>{x.pnl >= 0 ? "+" : ""}{x.pnl.toFixed(2)}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function DailyJournal() {
  const { settings, updateSettings } = useApp();
  const now = new Date();
  const [y, setY] = useState(now.getFullYear());
  const [m, setM] = useState(now.getMonth());
  const [edit, setEdit] = useState<string | null>(null);
  const [pnl, setPnl] = useState("");
  const [note, setNote] = useState("");
  const [mood, setMood] = useState<"great" | "ok" | "bad">("ok");
  const J = settings.journal || {};
  const key = (d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const days = new Date(y, m + 1, 0).getDate();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const monthKeys = Object.keys(J).filter((k) => k.startsWith(`${y}-${String(m + 1).padStart(2, "0")}`));
  const total = monthKeys.reduce((a, k) => a + (J[k].pnl || 0), 0);
  const green = monthKeys.filter((k) => J[k].pnl > 0).length, red = monthKeys.filter((k) => J[k].pnl < 0).length;
  const open = (d: number) => { const k = key(d); setEdit(k); setPnl(J[k] ? String(J[k].pnl) : ""); setNote(J[k]?.note ?? ""); setMood(J[k]?.mood ?? "ok"); };
  const save = () => {
    if (!edit) return;
    const next = { ...J };
    if (!pnl && !note) delete next[edit]; else next[edit] = { pnl: parseFloat(pnl) || 0, note, mood };
    updateSettings({ journal: next });
    setEdit(null);
    toast("Journal saved");
  };
  const shift = (d: number) => { let mm = m + d, yy = y; if (mm < 0) { mm = 11; yy--; } if (mm > 11) { mm = 0; yy++; } setM(mm); setY(yy); };
  const isToday = (d: number) => y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select value={m} onChange={(e) => setM(+e.target.value)} className="input h-10 w-auto font-medium">{MONTHS.map((x, i) => <option key={x} value={i}>{x}</option>)}</select>
        <select value={y} onChange={(e) => setY(+e.target.value)} className="input h-10 w-auto font-medium">{[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((x) => <option key={x}>{x}</option>)}</select>
        <div className="ml-auto flex gap-1"><button onClick={() => shift(-1)} className="btn-ghost h-10 w-10 p-0"><ChevronLeft size={16} /></button><button onClick={() => shift(1)} className="btn-ghost h-10 w-10 p-0"><ChevronRight size={16} /></button></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-mute">Month P&amp;L</div><div className={cn("num mt-1 text-xl font-semibold", total > 0 ? "text-bull" : total < 0 ? "text-bear" : "text-white")}>₹{total.toLocaleString("en-IN")}</div></div>
        <div className="card p-4"><div className="text-xs text-mute">Days logged</div><div className="num mt-1 text-xl font-semibold text-white">{monthKeys.length}</div></div>
        <div className="card p-4"><div className="text-xs text-mute">Green / red</div><div className="num mt-1 text-xl font-semibold"><span className="text-bull">{green}</span> <span className="text-mute">/</span> <span className="text-bear">{red}</span></div></div>
      </div>
      <div className="card mt-4 p-4">
        <div className="grid grid-cols-7 gap-2 text-center text-[11px] text-mute">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i} className="py-1">{d}</div>)}</div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: lead }).map((_, i) => <div key={"e" + i} />)}
          {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
            const e = J[key(d)];
            return (
              <button key={d} onClick={() => open(d)} className={cn("flex h-20 flex-col items-center justify-center rounded-xl border text-sm transition hover:border-white/25 sm:h-24", isToday(d) ? "border-[#5EC8FF]" : "border-transparent", e ? (e.pnl > 0 ? "bg-bull/[0.12]" : e.pnl < 0 ? "bg-bear/[0.12]" : "bg-white/[0.06]") : "bg-white/[0.03]")}>
                <span className="font-semibold text-white">{d}</span>
                {e && <span className={cn("num mt-1 font-mono text-[11px]", e.pnl > 0 ? "text-bull" : e.pnl < 0 ? "text-bear" : "text-mute")}>{e.pnl > 0 ? "+" : ""}{e.pnl.toLocaleString("en-IN")}</span>}
                {e?.note && <span className="mt-0.5 h-1 w-1 rounded-full bg-white/50" />}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-mute">Tap any day to log your P&amp;L and what you learned. Your journal syncs to your account.</p>
      {edit && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 px-4 backdrop-blur-sm" onClick={() => setEdit(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-void-850 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="text-lg font-semibold text-white">{new Date(edit + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</div>
            <label className="mt-4 block"><span className="label">P&amp;L (₹, use minus for a loss)</span><input autoFocus value={pnl} onChange={(e) => setPnl(e.target.value)} inputMode="decimal" className="input mt-1 h-10 font-mono" placeholder="e.g. 1250 or -400" /></label>
            <label className="mt-3 block"><span className="label">Notes — what worked, what didn&apos;t</span><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} className="input mt-1 resize-none text-sm" /></label>
            <div className="mt-3 flex gap-1.5">{(["great", "ok", "bad"] as const).map((x) => <button key={x} onClick={() => setMood(x)} className={cn("chip capitalize", mood === x && "border-mint/50 text-mint")}>{x === "great" ? "😄" : x === "ok" ? "😐" : "😣"} {x}</button>)}</div>
            <div className="mt-5 flex gap-2"><button onClick={save} className="btn-primary flex-1">Save day</button><button onClick={() => setEdit(null)} className="btn-ghost">Cancel</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function Journal() {
  const { setups, deleteSetup, updateSetups } = useApp();
  const tickers = useTickers();
  const [f, setF] = useState<"all" | "open" | "won" | "lost">("all");
  const [busy, setBusy] = useState(false);

  const done = setups.filter((s) => s.status !== "open");
  const won = done.filter((s) => s.status.startsWith("tp")).length;
  const lost = done.filter((s) => s.status === "sl").length;
  const byTf = useMemo(() => {
    const m: Record<string, { w: number; l: number }> = {};
    done.forEach((s) => {
      m[s.tf] = m[s.tf] || { w: 0, l: 0 };
      if (s.status.startsWith("tp")) m[s.tf].w++;
      if (s.status === "sl") m[s.tf].l++;
    });
    return m;
  }, [done]);
  const list = setups.filter((s) => f === "all" || (f === "open" ? s.status === "open" : f === "won" ? s.status.startsWith("tp") : s.status === "sl"));

  const refresh = async () => {
    setBusy(true);
    const p = await resolveSetups(setups);
    updateSetups(p);
    setBusy(false);
    toast(p.length ? `${p.length} setup${p.length > 1 ? "s" : ""} updated` : "Journal is up to date");
  };

  return (
    <div>
      <PageHeader icon={BookOpenCheck} title="AI setup tracker" sub="Every AI setup you track is followed candle by candle until it hits a target, the stop, or expires." right={<button onClick={refresh} disabled={busy} className="btn-ghost">{busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check outcomes</button>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5"><div className="label">Tracked setups</div><div className="num mt-1 text-3xl font-semibold text-white">{setups.length}</div><div className="text-xs text-mute">{setups.filter((s) => s.status === "open").length} still open</div></div>
        <div className="card p-5"><div className="label">Hit rate</div><div className={cn("num mt-1 text-3xl font-semibold", won >= lost ? "text-bull" : "text-bear")}>{won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : "—"}</div><div className="text-xs text-mute">{won} reached a target · {lost} stopped</div></div>
        <div className="card p-5 xl:col-span-2">
          <div className="label">By timeframe</div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {["15m", "1h", "4h", "1d"].map((tf) => {
              const x = byTf[tf];
              const r = x && x.w + x.l ? x.w / (x.w + x.l) : null;
              return (
                <div key={tf} className="rounded-xl bg-white/[0.03] p-3 text-center ring-1 ring-white/[0.05]">
                  <div className="font-mono text-xs text-mute">{tf.toUpperCase()}</div>
                  <div className={cn("num mt-1 font-mono text-lg", r === null ? "text-mute" : r >= 0.5 ? "text-bull" : "text-bear")}>{r === null ? "—" : `${Math.round(r * 100)}%`}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-6 flex rounded-xl bg-white/[0.04] p-1 sm:inline-flex">
        {([["all", "All"], ["open", "Open"], ["won", "Won"], ["lost", "Lost"]] as const).map(([k, l]) => <button key={k} onClick={() => setF(k)} className={cn("tab", f === k && "tab-on")}>{l}</button>)}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {list.map((s) => {
          const p = tickers[s.symbol]?.price;
          const move = p ? ((p - s.entry) / s.entry) * 100 * (s.action === "LONG" ? 1 : -1) : null;
          return (
            <div key={s.id} className="card p-4">
              <div className="flex items-center gap-3">
                <CoinIcon symbol={s.symbol} size={30} />
                <div className="flex-1">
                  <Link href={`/coin/${s.symbol}?tf=${s.tf}`} className="font-medium text-white hover:text-mint">{s.symbol} <span className="font-mono text-xs text-mute">{s.tf.toUpperCase()}</span></Link>
                  <div className="text-[11px] text-mute">{timeAgo(s.createdAt)} · {s.confidence}% confidence</div>
                </div>
                <ActionBadge action={s.action} size="sm" />
                <span className={cn("rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold", STATUS[s.status][1])}>{STATUS[s.status][0]}</span>
              </div>
              <div className="mt-3 grid grid-cols-5 gap-1.5 text-center font-mono text-[11px]">
                {[["Entry", s.entry, "text-white"], ["SL", s.stop, "text-bear"], ["TP1", s.tp1, "text-bull"], ["TP2", s.tp2, "text-bull"], ["TP3", s.tp3, "text-bull"]].map(([a, b, c]) => (
                  <div key={a as string} className="rounded-lg bg-white/[0.03] py-1.5"><div className="text-[9px] text-mute">{a as string}</div><div className={cn("num", c as string)}>{fmtPrice(b as number)}</div></div>
                ))}
              </div>
              {s.reasons[0] && <p className="mt-3 line-clamp-1 text-xs text-mute">{s.reasons[0]}</p>}
              <div className="mt-3 flex items-center justify-between">
                <span className={cn("num font-mono text-xs", move === null ? "text-mute" : move >= 0 ? "text-bull" : "text-bear")}>{move === null ? "" : `${move >= 0 ? "+" : ""}${move.toFixed(2)}% since entry`}</span>
                <div className="flex gap-1.5">
                  {s.status === "open" && p && (
                    <button onClick={() => openTradeTicket({ symbol: s.symbol, side: s.action as "LONG" | "SHORT", entry: p, stop: s.stop, tp1: s.tp1, tp2: s.tp2, tp3: s.tp3, tf: s.tf, confidence: s.confidence, source: "ai" })} className="chip hover:text-white"><Wallet size={12} /> Trade</button>
                  )}
                  <button onClick={() => deleteSetup(s.id)} className="chip hover:border-bear/40 hover:text-bear"><Trash2 size={12} /></button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!list.length && <div className="card mt-2 p-10 text-center text-sm text-mute">No setups here yet. Open any coin and press <span className="text-white">Track setup</span> on its AI verdict.</div>}
    </div>
  );
}
