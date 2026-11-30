"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { VoiceAgent } from "@/components/VoiceAgent";
import { Activity, BarChart3, CandlestickChart, BookOpenCheck, Bot, Cloud, CloudOff, Crown, FlaskConical, LayoutDashboard, Loader2, LogOut, Menu, Radar, ScanSearch, Search, Settings, ShieldCheck, Wallet } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TickerTape } from "@/components/ui/TickerTape";
import { Toaster, toast } from "@/components/ui/Toast";
import { TradeDialogHost } from "@/components/terminal/TradeDialog";
import { COINS } from "@/lib/coins";
import { resolveSetups } from "@/lib/journal";
import { esc, sendTelegram, SERVER_ALERTS } from "@/lib/telegram";
import { liveSignal, parseRules } from "@/lib/backtest";
import { isSwingTf } from "@/lib/swing";
import { replay, step, type PlanEvent } from "@/lib/paperPlan";
import { liveSetups } from "@/lib/allSetups";
import { instOf } from "@/lib/strategies";
import { loadAiModels } from "@/lib/ai";
import type { Timeframe } from "@/lib/coins";
import type { DeployedStrategy, Trade } from "@/lib/store";
import { getAllTickers, getCandles, getCandlesSince, getTickers, setExchange, streamPrices, type Ticker } from "@/lib/market";
import { useApp } from "@/lib/store";
import { cn, fmtPct, fmtPrice } from "@/lib/utils";

export const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/news", label: "Earth Radar", icon: Radar },
  { href: "/coin/BTC", label: "Charts", icon: CandlestickChart },
  { href: "/markets", label: "Markets", icon: BarChart3 },
  { href: "/signals", label: "Signal scanner", icon: ScanSearch },
  { href: "/proof", label: "Live proof", icon: ShieldCheck },
  { href: "/results", label: "Live results", icon: Activity },
  { href: "/strategies", label: "Strategies", icon: FlaskConical },
  { href: "/portfolio", label: "Paper trading", icon: Wallet },
  { href: "/journal", label: "Journal", icon: BookOpenCheck },
  { href: "/copilot", label: "AI copilot", icon: Bot },
  { href: "/settings", label: "Settings", icon: Settings },
];

function SyncBadge() {
  const { mode, sync, syncError } = useApp();
  if (mode !== "cloud") return <span title="Saved in this browser (Supabase not configured)" className="hidden items-center gap-1.5 text-[11px] text-mute xl:flex"><CloudOff size={13} /> Local</span>;
  return (
    <span title={syncError || "All changes saved to your account"} className={cn("hidden items-center gap-1.5 text-[11px] xl:flex", sync === "error" ? "text-bear" : "text-mute")}>
      {sync === "saving" ? <Loader2 size={13} className="animate-spin" /> : <Cloud size={13} className={sync === "error" ? "text-bear" : "text-mint"} />}
      {sync === "saving" ? "Saving" : sync === "error" ? "Sync error" : "Synced"}
    </span>
  );
}

/* ------------------------------ command palette ------------------------------ */
function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [all, setAll] = useState<Ticker[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    setTimeout(() => input.current?.focus(), 30);
    getAllTickers().then(setAll);
  }, [open]);
  const results = useMemo(() => {
    const s = q.trim().toUpperCase();
    const pages = NAV.filter((n) => !s || n.label.toUpperCase().includes(s)).map((n) => ({ kind: "page" as const, key: n.href, label: n.label, href: n.href, icon: n.icon }));
    const known = COINS.filter((c) => !s || c.symbol.includes(s) || c.name.toUpperCase().includes(s)).map((c) => c.symbol);
    const extra = s ? all.filter((t) => t.symbol.includes(s) && !known.includes(t.symbol)).slice(0, 12).map((t) => t.symbol) : [];
    const coins = [...known, ...extra].slice(0, 14).map((sym) => {
      const t = all.find((x) => x.symbol === sym);
      return { kind: "coin" as const, key: sym, label: sym, href: `/coin/${sym}`, name: COINS.find((c) => c.symbol === sym)?.name ?? sym, t };
    });
    return [...coins, ...pages.slice(0, s ? 5 : 9)];
  }, [q, all]);
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -12, scale: 0.98 }} className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-void-850 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-white/[0.06] px-4">
              <Search size={17} className="text-mute" />
              <input
                ref={input}
                value={q}
                onChange={(e) => { setQ(e.target.value); setSel(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(results.length - 1, x + 1)); }
                  if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
                  if (e.key === "Enter") {
                    const r = results[sel];
                    if (r) go(r.href);
                    else if (/^[A-Za-z0-9]{2,12}$/.test(q.trim())) go(`/coin/${q.trim().toUpperCase()}`);
                  }
                  if (e.key === "Escape") onClose();
                }}
                placeholder="Search 400+ coins or jump to a page…"
                className="h-14 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-mute/70"
              />
              <kbd className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-mute">ESC</kbd>
            </div>
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {results.map((r, i) => (
                <button key={r.kind + r.key} onMouseEnter={() => setSel(i)} onClick={() => go(r.href)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", sel === i ? "bg-white/[0.06]" : "")}>
                  {r.kind === "coin" ? <CoinIcon symbol={r.label} size={26} /> : <span className="grid h-[26px] w-[26px] place-items-center rounded-lg bg-white/5 text-mute"><r.icon size={15} /></span>}
                  <span className="flex-1">
                    <span className="text-sm text-white">{r.kind === "coin" ? r.label : r.label}</span>
                    {r.kind === "coin" && <span className="ml-2 text-xs text-mute">{r.name}</span>}
                  </span>
                  {r.kind === "coin" && r.t && (
                    <span className="num text-right font-mono text-xs">
                      <span className="text-white">${fmtPrice(r.t.price)}</span>{" "}
                      <span className={r.t.change24h >= 0 ? "text-bull" : "text-bear"}>{fmtPct(r.t.change24h)}</span>
                    </span>
                  )}
                  {r.kind === "page" && <span className="label text-[9px]">page</span>}
                </button>
              ))}
              {!results.length && <p className="px-3 py-6 text-center text-sm text-mute">Press Enter to open “{q.toUpperCase()}/USDT”.</p>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------ background engines ------------------------------ */
function PaperEngine() {
  const { trades, closeTrade, bookTp1, markChecked, setups, updateSetups, settings, updateSettings } = useApp();
  const openRef = useRef(trades);
  openRef.current = trades;
  const setRef = useRef(settings);
  setRef.current = settings;
  const closing = useRef(new Set<string>());
  useEffect(() => {
    const firing = new Set<string>();
    const check = (prices: Record<string, number>) => {
      const alerts = setRef.current.alerts || [];
      const hit = alerts.filter((a) => !a.fired && !firing.has(a.id) && prices[a.symbol] && (a.op === "above" ? prices[a.symbol] >= a.price : prices[a.symbol] <= a.price));
      if (hit.length) {
        hit.forEach((a) => {
          firing.add(a.id);
          toast(`🔔 ${a.symbol} ${a.op === "above" ? "crossed above" : "dropped below"} $${fmtPrice(a.price)}`, a.note || `Now $${fmtPrice(prices[a.symbol])}`, "info");
          if (setRef.current.telegram?.alerts && !SERVER_ALERTS) sendTelegram(setRef.current.telegram, `🔔 <b>${a.symbol}</b> ${a.op === "above" ? "crossed above" : "dropped below"} <b>$${fmtPrice(a.price)}</b>\nNow $${fmtPrice(prices[a.symbol])}${a.note ? `\n${esc(a.note)}` : ""}\n<i>CoinLens price alert</i>`);
        });
        updateSettings({ alerts: alerts.map((a) => (hit.some((h) => h.id === a.id) ? { ...a, fired: Date.now() } : a)) });
      }
      openRef.current.filter((t) => t.status === "open" && !closing.current.has(t.id)).forEach((t) => {
        const p = prices[t.symbol];
        if (!p) return;
        apply(t, step(t, p, p, Date.now(), !!t.tp1Hit, t.stop));
      });
    };
    /** apply plan events: TP1 → bank half + stop to entry; close → exit */
    const apply = (t: Trade, ev: PlanEvent[]) => {
      for (const e of ev) {
        if (e.kind === "tp1") {
          bookTp1(t.id, e.price);
          const half = ((t.side === "LONG" ? 1 : -1) * (e.price - t.entry) * t.qty) / 2;
          toast(`${t.symbol} ${t.side} — TP1 hit`, `Booked 50% (+${half.toFixed(2)} USDT) · stop moved to entry`, "success");
          if (setRef.current.telegram?.trades) sendTelegram(setRef.current.telegram, `🎯 <b>${t.symbol} ${t.side}</b> TP1 hit — 50% booked (+${half.toFixed(2)} USDT), stop moved to entry\n<i>CoinLens paper trading</i>`);
          t = { ...t, tp1Hit: true, stop: t.entry, qty: t.qty / 2, margin: t.margin / 2, booked: (t.booked ?? 0) + half };
        } else {
          closing.current.add(t.id);
          closeTrade(t.id, e.price, e.reason, e.at);
          const pnl = (t.booked ?? 0) + (t.side === "LONG" ? 1 : -1) * (e.price - t.entry) * t.qty;
          toast(`${t.symbol} ${t.side} closed — ${e.reason}`, `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} USDT`, pnl >= 0 ? "success" : "error");
          if (setRef.current.telegram?.trades) sendTelegram(setRef.current.telegram, `${pnl >= 0 ? "✅" : "🛑"} <b>${t.symbol} ${t.side}</b> closed — ${e.reason}\nExit ${fmtPrice(e.price)} · PnL <b>${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} USDT</b>\n<i>CoinLens paper trading</i>`);
          return;
        }
      }
    };
    /** catch-up: replay real 1-minute candles since the last check (covers time the app was closed) */
    const catchUp = async () => {
      for (const t of openRef.current.filter((x) => x.status === "open" && !closing.current.has(x.id))) {
        const from = Math.max(t.openedAt, t.checkedAt ?? 0);
        if (Date.now() - from < 90_000) continue;
        try {
          const gapMin = (Date.now() - from) / 60_000;
          const tf = gapMin > 950 ? "15m" : "1m";
          const c = await getCandlesSince(t.symbol, tf as any, from, 1000);
          const closedC = c.filter((k) => k.time * 1000 + (tf === "1m" ? 60_000 : 900_000) <= Date.now());
          const { events, last } = replay(t, closedC, from);
          if (events.length) apply(t, events);
          else if (closedC.length) markChecked(t.id, last);
        } catch { /* live data unreachable — try again next minute, never guess */ }
      }
    };
    const poll = async () => {
      if (!openRef.current.some((t) => t.status === "open") && !(setRef.current.alerts || []).some((a) => !a.fired)) return;
      const known = await getTickers();
      const prices: Record<string, number> = Object.fromEntries(Object.values(known).map((t) => [t.symbol, t.price]));
      if (openRef.current.some((t) => t.status === "open" && !prices[t.symbol]) || (setRef.current.alerts || []).some((a) => !a.fired && !prices[a.symbol])) (await getAllTickers()).forEach((t) => (prices[t.symbol] = t.price));
      check(prices);
    };
    poll();
    catchUp();
    const iv = setInterval(poll, 8000);
    const iv2 = setInterval(catchUp, 60_000);
    const stop = streamPrices(check);
    return () => { clearInterval(iv); clearInterval(iv2); stop(); };
  }, [closeTrade, bookTp1, markChecked, updateSettings]);

  const setupRef = useRef(setups);
  setupRef.current = setups;
  useEffect(() => {
    const run = async () => {
      const patch = await resolveSetups(setupRef.current);
      if (patch.length) updateSetups(patch);
    };
    const t = setTimeout(run, 4000);
    const iv = setInterval(run, 120_000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [updateSetups]);
  return null;
}

/* Without the 24/7 server scanner, the open tab watches the user's coins for new setups on the timeframes they picked */
function AutoSetupRunner() {
  const { settings } = useApp();
  const ref = useRef(settings);
  ref.current = settings;
  useEffect(() => {
    if (SERVER_ALERTS) return;
    let busy = false;
    const run = async () => {
      const a = ref.current.auto;
      if (busy || !a?.enabled) return;
      busy = true;
      let sent: Record<string, number> = {};
      try { sent = JSON.parse(localStorage.getItem("coinlens:sentSetups") || "{}"); } catch {}
      for (const sym of (a.coins || []).slice(0, 15)) {
        try {
          await loadAiModels().catch(() => {});
          const day = closedOnlyC(await getCandles(sym, "1d", 400), 86400);
          for (const tf of (a.tfs || []).filter(isSwingTf)) {
            const sec = ({ "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200, "1d": 86400 } as Record<string, number>)[tf];
            const c = tf === "1d" ? day : closedOnlyC(await getCandles(sym, tf as any, 700), sec);
            const sig = liveSetups(c, day, tf, instOf(sym)).filter((x) => x.barsAgo <= 1)[0];
            if (!sig || (a.strongOnly && sig.label !== "Strong setup")) continue;
            const id = `${sym}:${tf}:${sig.key}:${sig.time}`;
            if (sent[id]) continue;
            sent[id] = Date.now();
            const side = sig.dir === 1 ? "LONG" : "SHORT";
            const lbl = `${sig.label} · ${sig.name}`;
            toast(`${side} ${sym} · ${tf.toUpperCase()} · ${lbl}`, `${sig.pending ? "Limit" : "Entry"} ${fmtPrice(sig.entry)} · SL ${fmtPrice(sig.stop)} · TP1 ${fmtPrice(sig.tp1)}`);
            if (ref.current.telegram?.signals) sendTelegram(ref.current.telegram, `${sig.dir === 1 ? "🟢" : "🔴"} <b>${sym} ${side} · ${tf.toUpperCase()} · ${lbl}</b>\n${sig.pending ? "Limit" : "Entry"} <b>${fmtPrice(sig.entry)}</b>\nStop-loss <b>${fmtPrice(sig.stop)}</b>\nTP1 <b>${fmtPrice(sig.tp1)}</b> (${sig.rr[0]}R) → book 50%, SL to entry\nTP2 <b>${fmtPrice(sig.tp2)}</b> (${sig.rr[1]}R)`);
          }
        } catch {}
      }
      try { localStorage.setItem("coinlens:sentSetups", JSON.stringify(Object.fromEntries(Object.entries(sent).filter(([, t]) => Date.now() - t < 14 * 86400e3)))); } catch {}
      busy = false;
    };
    const t0 = setTimeout(run, 8000);
    const iv = setInterval(run, 5 * 60e3);
    return () => { clearTimeout(t0); clearInterval(iv); };
  }, []);
  return null;
}
const closedOnlyC = (c: import("@/lib/market").Candle[], sec: number) => (c.length > 1 && c[c.length - 1].time + sec > Date.now() / 1000 ? c.slice(0, -1) : c);

/* deployed strategies trade the paper account on every closed candle */
function StrategyRunner() {
  const { settings, updateSettings, trades, openTrade, closeTrade } = useApp();
  const ref = useRef({ settings, trades });
  ref.current = { settings, trades };
  useEffect(() => {
    let busy = false;
    const run = async () => {
      const dep = ref.current.settings.deployed || [];
      if (busy || !dep.length) return;
      busy = true;
      const updates: Record<string, Partial<DeployedStrategy>> = {};
      for (const d of dep) {
        try {
          const c = await getCandles(d.symbol, d.tf as Timeframe, 300);
          const sig = liveSignal(c, parseRules(d.rules).rules);
          if (!sig || (d.lastBar && sig.time <= d.lastBar)) continue;
          updates[d.id] = { lastBar: sig.time };
          const open = ref.current.trades.find((t) => t.status === "open" && t.note === `strategy:${d.id}`);
          const side = parseRules(d.rules).rules.side === "short" ? "SHORT" : "LONG";
          if (open && sig.exit) {
            closeTrade(open.id, sig.price, `${d.name}: exit rule`);
            const pnl = (open.side === "LONG" ? 1 : -1) * (sig.price - open.entry) * open.qty;
            updates[d.id] = { ...updates[d.id], pnl: d.pnl + pnl };
          } else if (!open && sig.entry) {
            const r = openTrade({ symbol: d.symbol, side, tf: d.tf, entry: sig.price, stop: sig.stop, tp1: null, tp2: sig.tp, tp3: null, qty: (d.margin * d.leverage) / sig.price, leverage: d.leverage, margin: d.margin, source: "strategy", note: `strategy:${d.id}` });
            if (r.ok) {
              updates[d.id] = { ...updates[d.id], trades: d.trades + 1 };
              toast(`⚡ ${d.name} opened ${side} ${d.symbol}`, `@ $${fmtPrice(sig.price)}`, "info");
              if (ref.current.settings.telegram?.signals) sendTelegram(ref.current.settings.telegram, `⚡ <b>${esc(d.name)}</b> → <b>${side} ${d.symbol}</b> (${d.tf})\nEntry $${fmtPrice(sig.price)}${sig.stop ? ` · SL $${fmtPrice(sig.stop)}` : ""}${sig.tp ? ` · TP $${fmtPrice(sig.tp)}` : ""}\n<i>CoinLens deployed strategy (paper)</i>`);
            }
          }
        } catch {}
      }
      if (Object.keys(updates).length) updateSettings({ deployed: (ref.current.settings.deployed || []).map((d) => (updates[d.id] ? { ...d, ...updates[d.id] } : d)) });
      busy = false;
    };
    const t = setTimeout(run, 5000);
    const iv = setInterval(run, 60_000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [openTrade, closeTrade, updateSettings]);
  return null;
}

/* ------------------------------ shell ------------------------------ */
export function ExchangeSwitch({ className }: { className?: string }) {
  const { settings, updateSettings } = useApp();
  return (
    <div className={cn("flex rounded-lg bg-white/[0.04] p-0.5 text-[11px]", className)} title="Market data source">
      {([["binance", "Binance"], ["delta", "Delta"]] as const).map(([k, l]) => (
        <button key={k} onClick={() => { setExchange(k); updateSettings({ exchange: k }); }} className={cn("rounded-md px-2 py-1 font-medium transition", settings.exchange === k ? "bg-white/10 text-white" : "text-mute hover:text-white")}>{l}</button>
      ))}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, ready, signOut, mode, settings } = useApp();
  useEffect(() => { setExchange(settings.exchange || "binance"); }, [settings.exchange]);
  const router = useRouter();
  const path = usePathname();
  const [pal, setPal] = useState(false);
  const [nav, setNav] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => { if (ready && !user) router.replace("/login"); }, [ready, user, router]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((x) => !x); }
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) { e.preventDefault(); setPal(true); }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  useEffect(() => { setNav(false); setMenu(false); }, [path]);

  if (!ready || !user)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="animate-spin text-mint" />
      </div>
    );

  const active = (href: string) => (href === "/coin/BTC" ? path.startsWith("/coin/") : path === href || (href !== "/dashboard" && path.startsWith(href)));
  const initials = user.name.split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase();

  const Side = (
    <aside className="flex h-full w-[248px] flex-col border-r border-white/[0.06] bg-void-900/95 backdrop-blur-xl">
      <div className="flex h-16 items-center px-5"><Link href="/dashboard"><Logo small /></Link></div>
      <button onClick={() => setPal(true)} className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-sm text-mute transition hover:border-white/15 hover:text-white">
        <Search size={15} /> <span className="flex-1">Search coins…</span>
        <kbd className="rounded border border-white/10 px-1 font-mono text-[10px]">⌘K</kbd>
      </button>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition", active(n.href) ? "bg-white/[0.06] text-white" : "text-mute hover:bg-white/[0.03] hover:text-white")}>
            {active(n.href) && <motion.span layoutId="nav-dot" className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-mint shadow-[0_0_12px_#2EF2C8]" />}
            <n.icon size={17} className={active(n.href) ? "text-mint" : ""} />
            {n.label}
          </Link>
        ))}
      </nav>
      {user.plan === "Free" && (
        <div className="m-3 rounded-2xl border border-mint/20 bg-gradient-to-br from-mint/10 to-iris/10 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-white"><Crown size={15} className="text-hold" /> Go Pro</div>
          <p className="mt-1 text-xs text-mute">Unlimited setups, full scanner & backtests.</p>
          <Link href="/settings?tab=plan" className="btn-primary mt-3 w-full py-2 text-xs">Upgrade</Link>
        </div>
      )}
      <div className="border-t border-white/[0.06] p-3 text-[10.5px] text-mute/80">Built by Yash Prajapati</div>
    </aside>
  );

  return (
    <div className="min-h-screen">
      <div className="fixed inset-y-0 left-0 z-40 hidden lg:block">{Side}</div>
      <AnimatePresence>
        {nav && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" onClick={() => setNav(false)} />
            <motion.div className="absolute inset-y-0 left-0" initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ type: "spring", damping: 26, stiffness: 260 }}>{Side}</motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-void-950/80 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button className="rounded-lg p-1.5 text-white lg:hidden" onClick={() => setNav(true)} aria-label="Open menu"><Menu size={20} /></button>
            <div className="min-w-0 flex-1 overflow-hidden"><TickerTape className="h-14" speed="90s" /></div>
            <button onClick={() => setPal(true)} className="rounded-lg p-2 text-mute hover:text-white lg:hidden" aria-label="Search"><Search size={18} /></button>
            <SyncBadge />
            <ExchangeSwitch className="hidden md:flex" />
            <StatusBadge className="hidden sm:inline-flex" />
            <div className="relative">
              <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-2.5 hover:border-white/20">
                {user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full object-cover" /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-mint to-iris text-[11px] font-semibold text-void-950">{initials}</span>}
                <span className={cn("hidden rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase sm:inline", user.plan === "Free" ? "bg-white/10 text-mute" : "bg-hold/15 text-hold")}>{user.plan}</span>
              </button>
              <AnimatePresence>
                {menu && (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-white/10 bg-void-850 p-1.5 shadow-2xl">
                    <div className="px-3 py-2.5">
                      <div className="truncate text-sm font-medium text-white">{user.name}</div>
                      <div className="truncate text-xs text-mute">{user.email}</div>
                      <div className="mt-1 text-[10px] text-mute">{mode === "cloud" ? "Cloud account · synced" : "Local demo account"}</div>
                    </div>
                    <Link href="/settings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/80 hover:bg-white/5"><Settings size={15} /> Settings</Link>
                    <Link href="/settings?tab=plan" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/80 hover:bg-white/5"><Crown size={15} /> Plan & billing</Link>
                    <button onClick={async () => { await signOut(); router.replace("/login"); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-bear hover:bg-bear/10"><LogOut size={15} /> Log out</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
      <Palette open={pal} onClose={() => setPal(false)} />
      <PaperEngine />
      <Suspense fallback={null}><VoiceAgent /></Suspense>
      <StrategyRunner />
      <AutoSetupRunner />
      <TradeDialogHost />
      <Toaster />
    </div>
  );
}

export function PageHeader({ title, sub, right, icon: Icon }: { title: string; sub?: string; right?: React.ReactNode; icon?: any }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
          {Icon && <Icon size={24} className="text-mint" />}
          {title}
        </h1>
        {sub && <p className="mt-1 text-sm text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
