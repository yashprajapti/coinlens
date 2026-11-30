"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { toast } from "@/components/ui/Toast";
import { useApp } from "@/lib/store";
import { sendTelegram } from "@/lib/telegram";
import { DEFAULT_RISK } from "@/lib/store";
import { inr, inrSize, riskCheck } from "@/lib/risk";
import { AlertTriangle, ShieldCheck, Zap } from "lucide-react";
import { deltaOrder, getDelta } from "@/lib/deltaTrade";
import { cn, fmtPrice } from "@/lib/utils";

/** highest leverage at which the liquidation price is still at least 2× the stop distance away */
export const safeLev = (stopDistFrac: number) => Math.max(1, Math.min(25, Math.floor(0.95 / (2 * Math.max(stopDistFrac, 0.001)))));

export interface TradeDraft {
  symbol: string; side: "LONG" | "SHORT"; entry: number; stop?: number | null; tp1?: number | null; tp2?: number | null; tp3?: number | null;
  tf?: string; confidence?: number | null; source: "ai" | "manual";
}

export function TradeDialog({ draft, onClose }: { draft: TradeDraft | null; onClose: () => void }) {
  const { balance, settings, openTrade, trades } = useApp();
  const risk = { ...DEFAULT_RISK, ...(settings.risk || {}) };
  const [side, setSide] = useState<"LONG" | "SHORT">("LONG");
  const [margin, setMargin] = useState("500");
  const [lev, setLev] = useState(3);
  const [stop, setStop] = useState("");
  const [tp, setTp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!draft) return;
    setSide(draft.side);
    const sd = draft.stop ? Math.abs(draft.entry - draft.stop) / draft.entry : 0.03;
    setLev(Math.max(1, Math.min(settings.leverage || 3, safeLev(sd))));
    setStop(draft.stop ? String(+draft.stop.toPrecision(6)) : "");
    setTp(draft.tp2 ? String(+draft.tp2.toPrecision(6)) : "");
    setErr("");
    // default size: risk settings.riskPct of balance at the stop
    const riskAmt = (balance * (settings.risk?.riskPct || settings.riskPct || 1)) / 100;
    const dist = draft.stop ? Math.abs(draft.entry - draft.stop) / draft.entry : 0.03;
    const notional = riskAmt / Math.max(dist, 0.002);
    const m = Math.min(balance * 0.5, notional / Math.max(1, Math.min(settings.leverage || 3, safeLev(dist))));
    setMargin(String(Math.max(10, Math.floor(m))));
  }, [draft, balance, settings.leverage, settings.riskPct]);

  const calc = useMemo(() => {
    if (!draft) return null;
    const m = parseFloat(margin) || 0;
    const qty = (m * lev) / draft.entry;
    const sl = parseFloat(stop), t = parseFloat(tp);
    const dir = side === "LONG" ? 1 : -1;
    const risk = Number.isFinite(sl) ? dir * (sl - draft.entry) * qty : null;
    const reward = Number.isFinite(t) ? dir * (t - draft.entry) * qty : null;
    const liq = side === "LONG" ? draft.entry * (1 - 0.95 / lev) : draft.entry * (1 + 0.95 / lev);
    return { m, qty, risk, reward, liq, rr: risk && reward ? Math.abs(reward / risk) : null };
  }, [draft, margin, lev, stop, tp, side]);

  const check = useMemo(() => (draft ? riskCheck(trades, risk, balance, draft.symbol, side) : null), [draft, trades, balance, side, settings.risk]); // eslint-disable-line react-hooks/exhaustive-deps
  const real = useMemo(() => { const sl = parseFloat(stop); return draft && Number.isFinite(sl) ? inrSize(risk, draft.entry, sl, lev) : null; }, [draft, stop, lev, settings.risk]); // eslint-disable-line react-hooks/exhaustive-deps

  const [delta, setDeltaC] = useState<ReturnType<typeof getDelta>>(null);
  const [confirmLive, setConfirmLive] = useState(false);
  const [dBusy, setDBusy] = useState(false);
  const [dRes, setDRes] = useState<string[] | null>(null);
  useEffect(() => { if (draft) { setDeltaC(getDelta()); setConfirmLive(false); setDRes(null); } }, [draft]);
  const sendDelta = async () => {
    if (!draft || !delta || !real) return;
    if (check && !check.ok) return setErr(check.blocks[0]);
    if (delta.env === "live" && !confirmLive) return setErr("Tick the confirmation — this places a REAL order on Delta.");
    setDBusy(true); setErr("");
    const r = await deltaOrder(delta, { symbol: draft.symbol, side, qty: real.qty, stop: parseFloat(stop), tp1: draft.tp1 ?? undefined, tp2: parseFloat(tp) || undefined, leverage: lev }).catch((e) => ({ ok: false, error: String(e) }));
    setDBusy(false);
    if (!r.ok) return setErr(`Delta: ${r.error}`);
    setDRes(r.steps);
    toast(`Sent to Delta ${r.env}`, `${r.contracts} contracts · SL + TP orders placed`);
    if (settings.telegram?.trades) sendTelegram(settings.telegram, `⚡ <b>${side} ${draft.symbol}</b> sent to Delta ${r.env}\n${r.steps.join("\n")}`);
  };

  const submit = () => {
    if (!draft || !calc) return;
    if (check && !check.ok) return setErr(check.blocks[0]);
    const sl = parseFloat(stop), t = parseFloat(tp);
    const dir = side === "LONG" ? 1 : -1;
    if (Number.isFinite(sl) && dir * (sl - draft.entry) >= 0) return setErr(`Stop-loss must be ${side === "LONG" ? "below" : "above"} entry.`);
    if (Number.isFinite(t) && dir * (t - draft.entry) <= 0) return setErr(`Take-profit must be ${side === "LONG" ? "above" : "below"} entry.`);
    if (!Number.isFinite(sl)) return setErr("Every trade needs a stop-loss — that's what keeps one bad trade from wiping the account.");
    const sd = Math.abs(draft.entry - sl) / draft.entry, maxLev = safeLev(sd);
    if (lev > maxLev) return setErr(`At ${lev}× the liquidation price sits too close to your stop. Use ${maxLev}× or less for this stop (${(sd * 100).toFixed(2)}% away).`);
    const lossAtStop = Math.abs(sl - draft.entry) * calc.qty;
    if (lossAtStop > balance * 0.05) return setErr(`This size loses ${lossAtStop.toFixed(0)} USDT (${((lossAtStop / balance) * 100).toFixed(1)}% of your balance) if the stop is hit. Keep it under 5% — use the 1% / 2% risk buttons.`);
    setBusy(true);
    const r = openTrade({
      symbol: draft.symbol, side, tf: draft.tf, entry: draft.entry, stop: Number.isFinite(sl) ? sl : null, tp1: draft.tp1 ?? null, tp2: Number.isFinite(t) ? t : null, tp3: draft.tp3 ?? null,
      qty: calc.qty, leverage: lev, margin: calc.m, source: side === draft.side ? draft.source : "manual", confidence: draft.confidence ?? null,
    });
    setBusy(false);
    if (!r.ok) return setErr(r.error || "Could not open trade");
    toast(`${side} ${draft.symbol} opened`, `${fmtPrice(calc.qty)} ${draft.symbol} @ $${fmtPrice(draft.entry)} · ${lev}×`);
    if (settings.telegram?.trades) sendTelegram(settings.telegram, `📈 <b>${side} ${draft.symbol}</b> opened (paper) @ $${fmtPrice(draft.entry)} · ${lev}×${Number.isFinite(sl) ? `\nSL $${fmtPrice(sl)}` : ""}${Number.isFinite(t) ? ` · TP $${fmtPrice(t)}` : ""}\n<i>CoinLens</i>`);
    onClose();
  };

  return (
    <AnimatePresence>
      {draft && calc && (
        <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 px-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, scale: 0.97 }} className="w-full max-w-md rounded-2xl border border-white/10 bg-void-850 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <CoinIcon symbol={draft.symbol} size={32} />
              <div className="flex-1">
                <div className="font-medium text-white">Paper trade {draft.symbol}/USDT</div>
                <div className="text-xs text-mute">Entry at market · ${fmtPrice(draft.entry)}{draft.source === "ai" ? " · AI setup" : ""}</div>
              </div>
              <button onClick={onClose} className="text-mute hover:text-white"><X size={18} /></button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-1">
              {(["LONG", "SHORT"] as const).map((s) => (
                <button key={s} onClick={() => setSide(s)} className={cn("rounded-lg py-2 text-sm font-semibold transition", side === s ? (s === "LONG" ? "bg-bull text-void-950" : "bg-bear text-white") : "text-mute hover:text-white")}>{s}</button>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label text-[9.5px]">Margin (USDT)</span>
                <input className="input mt-1 h-10 font-mono" inputMode="decimal" value={margin} onChange={(e) => setMargin(e.target.value)} />
              </label>
              <label className="block">
                <span className="label text-[9.5px]">Leverage · {lev}×</span>
                <input type="range" min={1} max={25} value={lev} onChange={(e) => setLev(+e.target.value)} className="mt-4 w-full accent-[#2EF2C8]" />
                {Number.isFinite(parseFloat(stop)) && <span className={cn("mt-1 block text-[10.5px]", lev > safeLev(Math.abs(draft.entry - parseFloat(stop)) / draft.entry) ? "text-bear" : "text-mute")}>safe max {safeLev(Math.abs(draft.entry - parseFloat(stop)) / draft.entry)}× for this stop</span>}
              </label>
              <label className="block">
                <span className="label text-[9.5px] text-bear/80">Stop-loss</span>
                <input className="input mt-1 h-10 font-mono" inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} placeholder="required" />
              </label>
              <label className="block">
                <span className="label text-[9.5px] text-bull/80">Take-profit</span>
                <input className="input mt-1 h-10 font-mono" inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="optional" />
              </label>
            </div>
            <div className="mt-3 flex gap-1.5">
              {[0.5, 1, 2].map((p) => (
                <button key={p} onClick={() => { const sl = parseFloat(stop); if (!Number.isFinite(sl) || !draft) return setErr("Set the stop-loss first — size is based on it."); const dist = Math.abs(draft.entry - sl) / draft.entry; setMargin(String(Math.max(1, Math.floor(((balance * p) / 100 / Math.max(dist, 0.001)) / lev)))); setErr(""); }} className="chip hover:border-mint/40">{p}% risk</button>
              ))}
              <span className="ml-auto self-center text-[11px] text-mute">Available {balance.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDT</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.03] p-3 font-mono text-xs ring-1 ring-white/[0.05]">
              <span className="text-mute">Size</span><span className="num text-right text-white">{fmtPrice(calc.qty)} {draft.symbol}</span>
              <span className="text-mute">Position value</span><span className="num text-right text-white">${(calc.m * lev).toLocaleString("en-US", { maximumFractionDigits: 2 })}</span>
              <span className="text-mute">Risk at SL</span><span className="num text-right text-bear">{calc.risk !== null ? `${calc.risk.toFixed(2)} USDT` : "—"}</span>
              <span className="text-mute">Reward at TP</span><span className="num text-right text-bull">{calc.reward !== null ? `+${calc.reward.toFixed(2)} USDT` : "—"}</span>
              <span className="text-mute">Risk : reward</span><span className="num text-right text-white">{calc.rr ? `1 : ${calc.rr.toFixed(2)}` : "—"}</span>
              <span className="text-mute">Liquidation</span><span className="num text-right text-hold">${fmtPrice(calc.liq)}</span>
            </div>
            {real && (
              <div className="mt-3 rounded-xl bg-mint/[0.05] p-3 text-[11.5px] ring-1 ring-mint/15">
                <div className="flex items-center gap-1.5 font-medium text-mint"><ShieldCheck size={13} /> Real-money size · {inr(risk.capitalInr)} capital, {risk.riskPct}% risk</div>
                <div className="mt-1 text-white/85">Buy <b className="font-mono">{fmtPrice(real.qty)} {draft.symbol}</b> ≈ {inr(real.notionalInr)} position ({inr(real.marginInr)} margin at {lev}×). If the stop hits you lose ≈ <b className="text-bear">{inr(real.riskInr)}</b>.</div>
              </div>
            )}
            {!stop.trim() && <p className="mt-3 flex gap-2 rounded-lg border border-hold/25 bg-hold/[0.07] px-3 py-2 text-xs text-hold"><AlertTriangle size={13} className="mt-0.5 shrink-0" />No stop-loss. Trades without a stop are the #1 account killer — add one (the engine&apos;s stop is filled in automatically on live setups).</p>}
            {check && (check.blocks.length > 0 || check.warns.length > 0) && (
              <div className="mt-3 space-y-1.5">
                {check.blocks.map((b) => <p key={b} className="flex gap-2 rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-xs text-bear"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{b}</p>)}
                {check.warns.map((w) => <p key={w} className="flex gap-2 rounded-lg border border-hold/25 bg-hold/[0.07] px-3 py-2 text-xs text-hold"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{w}</p>)}
              </div>
            )}
            {err && <p className="mt-3 rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-xs text-bear">{err}</p>}
            {delta && real && (
              <div className={cn("mt-4 rounded-xl p-3 ring-1", delta.env === "live" ? "bg-bear/[0.06] ring-bear/25" : "bg-hold/[0.05] ring-hold/20")}>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="flex items-center gap-1.5 font-medium text-white"><Zap size={13} className="text-hold" /> Delta {delta.env === "live" ? "LIVE" : "testnet"} · {fmtPrice(real.qty)} {draft.symbol} ≈ {inr(real.notionalInr)}</span>
                  <button onClick={sendDelta} disabled={dBusy || (!!check && !check.ok)} className="chip border-hold/40 text-hold hover:text-white">{dBusy ? <Loader2 size={12} className="animate-spin" /> : "Send to Delta"}</button>
                </div>
                {delta.env === "live" && <label className="mt-2 flex items-start gap-2 text-[11.5px] text-white/85"><input type="checkbox" checked={confirmLive} onChange={(e) => setConfirmLive(e.target.checked)} className="mt-0.5 accent-[#FF4D6D]" />I understand this places a real order with real money: market entry, stop-loss {stop}, TP1 50% and TP2.</label>}
                {dRes && <ul className="mt-2 space-y-0.5 font-mono text-[10.5px] text-mute">{dRes.map((x) => <li key={x}>✓ {x}</li>)}</ul>}
              </div>
            )}
            <button onClick={submit} disabled={busy || !(calc.m > 0) || (!!check && !check.ok)} className={cn("mt-4 h-11 w-full", side === "LONG" ? "btn-bull" : "btn-bear")}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : check && !check.ok ? "Blocked by risk manager" : `Open ${side} · ${lev}×`}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* global opener so any page can open the ticket */
const openers = new Set<(d: TradeDraft) => void>();
export const openTradeTicket = (d: TradeDraft) => openers.forEach((f) => f(d));
export function TradeDialogHost() {
  const [d, setD] = useState<TradeDraft | null>(null);
  useEffect(() => {
    const f = (x: TradeDraft) => setD(x);
    openers.add(f);
    return () => { openers.delete(f); };
  }, []);
  return <TradeDialog draft={d} onClose={() => setD(null)} />;
}
