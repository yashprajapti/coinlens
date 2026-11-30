"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { BookmarkPlus, ChevronDown, CircleSlash, Crown, Minus, ShieldAlert, Sparkles, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { LANES, type Lane, type StrategyResult, type TrackRecord, type Verdict } from "@/lib/engine";
import { cn, fmtPct, fmtPrice } from "@/lib/utils";
import { DEFAULT_RISK, useApp } from "@/lib/store";
import { inr, inrSize } from "@/lib/risk";

export function ActionBadge({ action, size = "md" }: { action: string; size?: "sm" | "md" | "lg" }) {
  const Icon = action === "LONG" ? TrendingUp : action === "SHORT" ? TrendingDown : Minus;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-lg font-mono font-semibold tracking-wider ring-1", size === "lg" ? "px-3.5 py-2 text-lg" : size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs", action === "LONG" ? "bg-bull/15 text-bull ring-bull/30" : action === "SHORT" ? "bg-bear/15 text-bear ring-bear/30" : "bg-hold/15 text-hold ring-hold/30")}>
      <Icon size={size === "lg" ? 18 : 13} /> {action}
    </span>
  );
}

/** Setup strength instead of a raw % — the tested hit rate is shown underneath, never inflated */
export function StrengthRing({ v, size = 96 }: { v: Verdict; size?: number }) {
  const st = v.action !== "WAIT" ? v.strength : null;
  const r = size / 2 - 6, c = 2 * Math.PI * r;
  const col = !st ? "#F5B84A" : v.action === "LONG" ? "#2FE39A" : "#FF4D6D";
  const fill = !st ? 0 : st.tier === "strong" ? 1 : 0.72;
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.07)" strokeWidth="6" fill="none" strokeDasharray={st ? undefined : "3 5"} />
          {st && <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - fill) }} transition={{ duration: 1, ease: "easeOut" }} style={{ filter: `drop-shadow(0 0 7px ${col}99)` }} />}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className={cn("font-mono font-bold tracking-wider", size > 80 ? "text-[15px]" : "text-[12px]")} style={{ color: col }}>{!st ? "WAIT" : st.tier === "strong" ? "STRONG" : "GOOD"}</div>
            <div className="label -mt-0.5 text-[8px]">{st ? "setup" : "no setup"}</div>
          </div>
        </div>
      </div>
      {st && <div className="mt-1 text-center font-mono text-[10px] leading-tight text-mute">{Math.round(st.hit * 100)}% hit TP1<br />in {st.n} tests</div>}
    </div>
  );
}

export function ConfidenceRing({ value, action, size = 84 }: { value: number; action: string; size?: number }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r;
  const col = action === "LONG" ? "#2FE39A" : action === "SHORT" ? "#FF4D6D" : "#F5B84A";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.07)" strokeWidth="6" fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 1, ease: "easeOut" }} style={{ filter: `drop-shadow(0 0 6px ${col}88)` }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="num text-xl font-semibold text-white">{value}%</div>
          <div className="label -mt-0.5 text-[8.5px]">confidence</div>
        </div>
      </div>
    </div>
  );
}

export function VerdictCard({ v, symbol, tfLabel, onTrade, onLog, locked }: { v: Verdict; symbol: string; tfLabel: string; onTrade: () => void; onLog: () => void; locked?: boolean }) {
  const L = v.levels;
  const pct = (x: number) => ((x - v.price) / v.price) * 100;
  const { settings } = useApp();
  const risk = { ...DEFAULT_RISK, ...(settings.risk || {}) };
  const sizeInr = v.levels ? inrSize(risk, v.levels.entry, v.levels.stop) : null;
  if (locked)
    return (
      <div className="card relative overflow-hidden p-6 text-center">
        <div className="bg-grid absolute inset-0 opacity-40" />
        <div className="relative">
          <Crown className="mx-auto text-hold" />
          <h3 className="mt-3 text-lg font-medium text-white">Out of AI credits for today</h3>
          <p className="mt-1 text-sm text-mute">The Free plan includes 40 AI analyses per day. Upgrade for unlimited credits — charts stay free.</p>
          <Link href="/settings?tab=plan" className="btn-primary mt-5">Upgrade to Pro</Link>
        </div>
      </div>
    );
  return (
    <div className={cn("card relative overflow-hidden p-5", v.action !== "WAIT" && "border-glow")}>
      <div className={cn("pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full blur-3xl", v.action === "LONG" ? "bg-bull/15" : v.action === "SHORT" ? "bg-bear/15" : "bg-hold/10")} />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <div className="label">AI verdict · {symbol} · {tfLabel}</div>
          <div className="mt-2.5"><ActionBadge action={v.action} size="lg" /></div>
          <div className="mt-2.5 text-xs text-mute">{v.regime}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="chip text-[10px] capitalize">{v.mode} mode</span>
            <span className={cn("chip text-[10px]", v.htfTrend === 1 ? "border-bull/30 text-bull" : v.htfTrend === -1 ? "border-bear/30 text-bear" : "")}>HTF {v.htfTrend === 1 ? "uptrend" : v.htfTrend === -1 ? "downtrend" : "neutral"}</span>
            {v.action !== "WAIT" && <span className="chip text-[10px]">Quality {v.quality}/100</span>}
          </div>
        </div>
        <StrengthRing v={v} size={96} />
      </div>

      {v.setup && v.action !== "WAIT" && (
        <div className="relative mt-4 rounded-xl bg-gradient-to-r from-mint/[0.08] to-iris/[0.06] p-3 ring-1 ring-mint/20">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[13px] font-medium text-white">
              {v.grade && <span className={cn("rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-bold", v.grade === "A+" ? "bg-mint text-void-950" : "bg-white/10 text-white/80")}>{v.grade}</span>}
              {v.setup.name}
            </span>
            {v.setup.stats && v.setup.stats.n > 0 && (
              <span className="num font-mono text-[11px] text-mint">{Math.round(v.setup.stats.win * 100)}% · {v.setup.stats.exp >= 0 ? "+" : ""}{v.setup.stats.exp.toFixed(2)}R · {v.setup.stats.n}×</span>
            )}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-mute">{v.setup.desc}{v.setup.stats && v.setup.stats.n > 0 ? " — numbers are this setup's own record on this chart (fees included)." : ""}</p>
          {v.momentum && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([["move", `Push ${v.momentum.move.toFixed(1)} ATR`], ["volume", `Volume ${v.momentum.volX.toFixed(1)}×`], ["rsi", `RSI ${v.momentum.rsi.toFixed(0)}`], ["volatility", `Volatility ${v.momentum.atrX.toFixed(1)}×`]] as const).map(([k, label]) => (
                <span key={k} className={cn("chip text-[10px]", v.momentum!.checks[k] ? "border-mint/40 text-mint" : "text-mute")}>{v.momentum!.checks[k] ? "✓" : "·"} {label}</span>
              ))}
            </div>
          )}
        </div>
      )}
      {L ? (
        <div className="relative mt-5 overflow-hidden rounded-xl ring-1 ring-white/[0.06]">
          {[
            L.limit ? [`${v.action === "LONG" ? "Buy" : "Sell"} limit · ${L.limit.expiresIn} candle${L.limit.expiresIn > 1 ? "s" : ""} left`, fmtPrice(L.entry), "", "text-hold"] : ["Entry zone", `${fmtPrice(Math.min(...L.entryZone))} – ${fmtPrice(Math.max(...L.entryZone))}`, "", "text-white"],
            ["Stop-loss", fmtPrice(L.stop), fmtPct(pct(L.stop)), "text-bear"],
            [`Target 1 · ${L.rr[0]}R`, fmtPrice(L.tp1), fmtPct(pct(L.tp1)), "text-bull"],
            [`Target 2 · ${L.rr[1]}R`, fmtPrice(L.tp2), fmtPct(pct(L.tp2)), "text-bull"],
            [`Target 3 · ${L.rr[2].toFixed(1)}R`, fmtPrice(L.tp3), fmtPct(pct(L.tp3)), "text-bull"],
          ].map(([a, b, c, col], i) => (
            <div key={a} className={cn("flex items-center justify-between px-3.5 py-2.5 text-sm", i % 2 ? "bg-white/[0.015]" : "bg-white/[0.035]")}>
              <span className="text-mute">{a}</span>
              <span className="flex items-center gap-3 font-mono">
                <span className="text-[11px] text-mute">{c}</span>
                <span className={cn("num", col)}>{b}</span>
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between bg-white/[0.02] px-3.5 py-2 text-[11px] text-mute">
            <span>Risk {L.riskPct.toFixed(2)}% of price · ATR {v.atrPct.toFixed(2)}%</span>
            <span>Scale out: 50% at TP1 → stop to entry</span>
          </div>
          {sizeInr && (
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.05] bg-mint/[0.04] px-3.5 py-2 text-[11.5px]">
              <span className="text-mute">Your size ({inr(risk.capitalInr)} · {risk.riskPct}% risk)</span>
              <span className="font-mono text-white">{fmtPrice(sizeInr.qty)} {symbol} ≈ {inr(sizeInr.notionalInr)} · max loss <span className="text-bear">{inr(sizeInr.riskInr)}</span></span>
            </div>
          )}
        </div>
      ) : (
        <div className="relative mt-5 grid grid-cols-2 gap-2">
          <div className={cn("rounded-xl p-3 ring-1", v.watch?.dir === 1 ? "bg-bull/[0.06] ring-bull/20" : "bg-white/[0.02] ring-white/[0.06] opacity-60")}>
            <div className="label text-[9px] text-bull/80">Long trigger{v.watch ? ` · ${v.watch.tf}` : ""}</div>
            <div className="num mt-1 font-mono text-sm text-white">{v.watch && v.watch.dir !== 1 ? "off — daily trend not up" : `close above ${fmtPrice(v.triggers.longAbove)}`}</div>
          </div>
          <div className={cn("rounded-xl p-3 ring-1", v.watch?.dir === -1 ? "bg-bear/[0.06] ring-bear/20" : "bg-white/[0.02] ring-white/[0.06] opacity-60")}>
            <div className="label text-[9px] text-bear/80">Short trigger{v.watch ? ` · ${v.watch.tf}` : ""}</div>
            <div className="num mt-1 font-mono text-sm text-white">{v.watch && v.watch.dir !== -1 ? "off — daily trend not down" : `close below ${fmtPrice(v.triggers.shortBelow)}`}</div>
          </div>
        </div>
      )}
      {v.action === "WAIT" && v.read && <ReadCard r={v.read} tfLabel={tfLabel} />}

      <div className="relative mt-4">
        <div className="label text-[9.5px]">{v.action === "WAIT" ? "Why no trade" : "Why this trade"}</div>
        <ul className="mt-2 space-y-1.5">
          {v.reasons.map((r) => (
            <li key={r} className="flex gap-2 text-[13px] leading-snug text-white/85">
              <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", v.action === "LONG" ? "bg-bull" : v.action === "SHORT" ? "bg-bear" : "bg-hold")} />
              {r}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative mt-4 flex gap-2 rounded-xl bg-white/[0.03] p-3 text-xs text-mute ring-1 ring-white/[0.05]">
        <ShieldAlert size={15} className="mt-0.5 shrink-0 text-hold" /> {v.invalidation}
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-2">
        <button onClick={onTrade} className={cn("h-10", v.action === "SHORT" ? "btn-bear" : v.action === "LONG" ? "btn-bull" : "btn-ghost")}>
          <Wallet size={15} /> {v.action === "WAIT" ? "Manual trade" : "Paper trade"}
        </button>
        <button onClick={onLog} disabled={v.action === "WAIT"} className="btn-ghost h-10"><BookmarkPlus size={15} /> Track setup</button>
      </div>
      <p className="relative mt-3 text-center text-[10.5px] text-mute/70">Analysis, not financial advice.</p>
    </div>
  );
}

export function LanesPanel({ v }: { v: Verdict }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-white">Signal lanes</h3>
        <span className="num font-mono text-xs text-mute">net {v.score >= 0 ? "+" : ""}{v.score.toFixed(2)}</span>
      </div>
      <div className="mt-4 space-y-3.5">
        {v.lanes.map((l) => {
          const meta = LANES.find((x) => x.id === l.lane)!;
          return (
            <div key={l.lane}>
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/85">{meta.label} <span className="text-mute">· {Math.round(meta.weight * 100)}%</span></span>
                <span className={cn("font-mono", l.label === "Bullish" ? "text-bull" : l.label === "Bearish" ? "text-bear" : "text-mute")}>{l.label} {l.score >= 0 ? "+" : ""}{l.score.toFixed(2)}</span>
              </div>
              <div className="relative mt-1.5 h-2 rounded-full bg-white/[0.06]">
                <div className="absolute top-0 h-full w-px bg-white/25" style={{ left: "50%" }} />
                <motion.div className={cn("absolute top-0 h-full rounded-full", l.score >= 0 ? "bg-gradient-to-r from-bull/60 to-bull" : "bg-gradient-to-l from-bear/60 to-bear")} initial={{ width: 0 }} animate={{ width: `${Math.min(50, Math.abs(l.score) * 55)}%` }} style={l.score >= 0 ? { left: "50%" } : { right: "50%" }} transition={{ duration: 0.8 }} />
              </div>
              <div className="mt-1 flex gap-3 text-[10.5px] text-mute">
                <span className="text-bull/80">▲ {l.bullish}</span><span className="text-bear/80">▼ {l.bearish}</span><span>• {l.neutral}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StrategyList({ items }: { items: StrategyResult[] }) {
  const [lane, setLane] = useState<Lane | "all">("all");
  const [open, setOpen] = useState(true);
  const list = items.filter((s) => lane === "all" || s.lane === lane);
  return (
    <div className="card p-5">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between">
        <h3 className="text-sm font-medium text-white">Strategy votes <span className="text-mute">· {items.length}</span></h3>
        <ChevronDown size={16} className={cn("text-mute transition", !open && "-rotate-90")} />
      </button>
      {open && (
        <>
          <div className="mt-3 flex flex-wrap gap-1">
            {(["all", ...LANES.map((l) => l.id)] as const).map((id) => (
              <button key={id} onClick={() => setLane(id)} className={cn("tab px-2.5 py-1 capitalize", lane === id && "tab-on")}>{id}</button>
            ))}
          </div>
          <div className="mt-3 divide-y divide-white/[0.05]">
            {list.map((s) => (
              <div key={s.id} className="flex items-start gap-3 py-2.5">
                <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md", s.signal > 0 ? "bg-bull/15 text-bull" : s.signal < 0 ? "bg-bear/15 text-bear" : "bg-white/5 text-mute")}>
                  {s.signal > 0 ? <TrendingUp size={12} /> : s.signal < 0 ? <TrendingDown size={12} /> : <CircleSlash size={11} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] text-white">{s.name}</span>
                    {s.signal !== 0 && (
                      <span className="flex gap-0.5">
                        {[0.2, 0.4, 0.6, 0.8].map((th) => <span key={th} className={cn("h-2.5 w-1 rounded-full", s.strength >= th ? (s.signal > 0 ? "bg-bull" : "bg-bear") : "bg-white/10")} />)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs leading-snug text-mute">{s.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function TrackCard({ tr, mode }: { tr: TrackRecord | null; mode?: string }) {
  return (
    <div className="card p-5">
      <h3 className="text-sm font-medium text-white">Engine accuracy <span className="text-mute">· this chart</span></h3>
      <p className="mt-1 text-xs text-mute">The full engine replayed candle-by-candle on this chart&apos;s history, using only data available at each moment{mode ? ` (${mode} rules)` : ""}. Fees included; win = reached TP1 or closed in profit.</p>
      {tr ? (
        tr.signals ? (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[["Trades", tr.signals, "text-white"], ["Win rate", `${Math.round(tr.winRate * 100)}%`, tr.winRate >= 0.45 ? "text-bull" : tr.winRate >= 0.35 ? "text-hold" : "text-bear"], ["Avg / trade", `${tr.avgR >= 0 ? "+" : ""}${tr.avgR.toFixed(2)}R`, tr.avgR >= 0 ? "text-bull" : "text-bear"]].map(([a, b, c]) => (
                <div key={a as string} className="rounded-xl bg-white/[0.03] py-3 ring-1 ring-white/[0.05]">
                  <div className={cn("num font-mono text-lg", c as string)}>{b}</div>
                  <div className="label text-[9px]">{a}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {tr.samples.map((s, i) => (
                <span key={i} title={`${s.action} · ${s.r >= 0 ? "+" : ""}${s.r.toFixed(2)}R`} className={cn("h-2.5 w-2.5 rounded-sm", s.outcome === "win" ? "bg-bull" : s.outcome === "loss" ? "bg-bear" : "bg-white/20")} />
              ))}
            </div>
            <div className="mt-2 text-[11px] text-mute">{tr.wins} wins · {tr.losses} stopped · {tr.expired} expired · total {tr.totalR >= 0 ? "+" : ""}{tr.totalR.toFixed(1)}R</div>
          </>
        ) : (
          <p className="mt-4 text-xs text-mute">No trades in the replay window — the engine stayed flat on this chart.</p>
        )
      ) : (
        <div className="mt-4 space-y-2"><div className="skeleton h-14" /><div className="skeleton h-3 w-2/3" /></div>
      )}
    </div>
  );
}

const STEPS = [
  "Fetching 1,000 candles + higher timeframe",
  "Running 26 strategies across 5 lanes",
  "Reading order flow, funding & open interest",
  "Scanning the global news radar",
  "Testing 5 setup triggers on this chart's history",
  "Calibrating confidence & building the trade plan",
];

/** Pre-analysis card (Deeepr-style: analysis costs 1 credit) and the scanning animation */
export function AnalysePanel({ symbol, tfLabel, mode, credits, running, onAnalyse, cachedAt }: { symbol: string; tfLabel: string; mode: string; credits: number; running: boolean; onAnalyse: () => void; cachedAt?: number | null }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!running) { setStep(0); return; }
    const iv = setInterval(() => setStep((x) => Math.min(STEPS.length, x + 1)), 380);
    return () => clearInterval(iv);
  }, [running]);
  return (
    <div className="border-glow card relative overflow-hidden p-5">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-30" />
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-mint/15 blur-3xl" />
      <div className="relative">
        <div className="label">CoinLens AI · {symbol} · {tfLabel}</div>
        {!running ? (
          <>
            <h3 className="mt-3 text-lg font-semibold text-white">Get the AI trade setup</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-mute">Runs the full engine in <span className="capitalize text-white">{mode}</span> mode: bias from 26 strategies, validated setup triggers, self-calibration on this chart, then entry, stop-loss and three targets.</p>
            <button onClick={onAnalyse} disabled={credits <= 0} className="btn-primary mt-5 h-12 w-full text-[15px]">
              <Sparkles size={17} /> Analyse {symbol} <span className="ml-1 rounded-md bg-void-950/20 px-1.5 py-0.5 font-mono text-[11px]">1 credit</span>
            </button>
            <div className="mt-2 text-center text-[11px] text-mute">{Number.isFinite(credits) ? `${credits} credits left today` : "Unlimited credits"}{cachedAt ? " · re-analysis costs 1 credit" : ""}</div>
            {credits <= 0 && <Link href="/settings?tab=plan" className="btn-ghost mt-3 w-full"><Crown size={15} className="text-hold" /> Get more credits</Link>}
          </>
        ) : (
          <div className="mt-4">
            <div className="relative mx-auto h-24 w-24">
              <span className="absolute inset-0 animate-ping rounded-full border border-mint/40" />
              <span className="absolute inset-2 animate-spin-slow rounded-full border-2 border-dashed border-mint/50" />
              <span className="absolute inset-0 grid place-items-center"><Sparkles className="text-mint" /></span>
            </div>
            <ul className="mt-5 space-y-2">
              {STEPS.map((t, i) => (
                <li key={t} className={cn("flex items-center gap-2 font-mono text-[11.5px] transition", i < step ? "text-white/85" : i === step ? "text-mint" : "text-mute/50")}>
                  <span className={cn("grid h-4 w-4 place-items-center rounded-full text-[9px]", i < step ? "bg-mint text-void-950" : "border border-white/15")}>{i < step ? "✓" : ""}</span>
                  {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** Market read: which way the chart leans right now + a scalp plan. Honest about its tested hit rate. */
export function ReadCard({ r, tfLabel }: { r: NonNullable<Verdict["read"]>; tfLabel: string }) {
  const col = r.lean === 1 ? "text-bull" : r.lean === -1 ? "text-bear" : "text-hold";
  return (
    <div className={cn("relative mt-4 rounded-xl p-3.5 ring-1", r.lean === 1 ? "bg-bull/[0.05] ring-bull/20" : r.lean === -1 ? "bg-bear/[0.05] ring-bear/20" : "bg-white/[0.03] ring-white/[0.07]")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="label text-[9.5px]">Market read · {tfLabel}</div>
        <span className={cn("rounded-md bg-white/[0.05] px-2 py-0.5 text-[12px] font-semibold", col)}>{r.label}{r.lean ? ` · ${r.agree}/5 agree` : ""}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {r.votes.map((x) => (
          <span key={x.name} title={x.note} className={cn("rounded-md px-1.5 py-0.5 text-[11px] ring-1", x.dir === 1 ? "bg-bull/[0.07] text-bull ring-bull/15" : x.dir === -1 ? "bg-bear/[0.07] text-bear ring-bear/15" : "bg-white/[0.03] text-mute ring-white/[0.06]")}>
            {x.dir === 1 ? "▲" : x.dir === -1 ? "▼" : "•"} {x.name}
          </span>
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[11.5px]">
        {[["Range", `${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)}`], ["VWAP", fmtPrice(r.vwap)], [`Next ${r.move.bars} candles`, `±${(r.move.pct / 2).toFixed(2)}%`]].map(([a, b]) => (
          <div key={a} className="rounded-lg bg-white/[0.035] px-2 py-1.5"><div className="font-mono text-[9px] uppercase tracking-wider text-mute">{a}</div><div className="num mt-0.5 font-mono text-white">{b}</div></div>
        ))}
      </div>
      <p className="mt-2.5 text-[12.5px] leading-snug text-white/85"><span className={cn("font-semibold", col)}>If you scalp: </span>{r.plan.text}</p>
      {r.hit != null && <p className="mt-1.5 text-[10.5px] leading-snug text-mute">Tested on 10 coins: a lean pointed the right way {Math.round(r.hit * 100)}% of the time {r.move.bars} candles later (wins slightly bigger than losses, +{(r.edge ?? 0).toFixed(2)} ATR on average). It&apos;s context, not a signal — the Strong / Good setups are the edge.</p>}
    </div>
  );
}
