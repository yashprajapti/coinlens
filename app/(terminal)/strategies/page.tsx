"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Copy, Crown, FlaskConical, Loader2, Play, Plus, Rocket, Save, Square, Trash2, Upload, Wand2 } from "lucide-react";
import { EquityChart, TradesChart } from "@/components/terminal/MiniCharts";
import { toast } from "@/components/ui/Toast";
import { backtest, parseRules, PRESETS, type BtResult } from "@/lib/backtest";
import { COINS, resolveCoin, TIMEFRAMES, type Timeframe } from "@/lib/coins";
import { getCandles, type Candle } from "@/lib/market";
import { useApp } from "@/lib/store";
import { cn, fmtPrice, newId } from "@/lib/utils";

const pct = (x: number, d = 2) => `${x >= 0 ? "+" : ""}${x.toFixed(d)}%`;

export default function StrategyLab() {
  const { strategies, saveStrategy, deleteStrategy, user } = useApp();
  const [rules, setRules] = useState((PRESETS.find((p) => p.name === "CoinLens AI") ?? PRESETS[0]).rules);
  const [name, setName] = useState((PRESETS.find((p) => p.name === "CoinLens AI") ?? PRESETS[0]).name);
  const [symbol, setSymbol] = useState("BTC");
  const [tf, setTf] = useState<Timeframe>("4h");
  const [bars, setBars] = useState(1000);
  const [fee, setFee] = useState(0.1);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<BtResult | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [multi, setMulti] = useState<{ symbol: string; ret: number; win: number; dd: number; trades: number; pf: number }[] | null>(null);
  const [multiBusy, setMultiBusy] = useState(false);
  const parsed = useMemo(() => parseRules(rules), [rules]);
  const pro = user?.plan !== "Free";
  const { settings, updateSettings, trades } = useApp();
  const [side, setSide] = useState<"top" | "mine">("top");
  const [top, setTop] = useState<{ name: string; tag: string; rules: string; ret: number; win: number; trades: number }[] | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importTxt, setImportTxt] = useState("");
  const [depMargin, setDepMargin] = useState("500");
  const [depLev, setDepLev] = useState(2);
  const deployed = settings.deployed || [];
  const liveHere = deployed.find((d) => d.name === name && d.symbol === symbol.toUpperCase() && d.tf === tf);
  const depMarginSum = deployed.reduce((a, d) => a + d.margin, 0);
  const depPnl = deployed.reduce((a, d) => a + d.pnl, 0);

  // top performers: every preset backtested on the selected coin + timeframe
  useEffect(() => {
    let alive = true;
    setTop(null);
    (async () => {
      const c = await getCandles(symbol.toUpperCase(), tf, 1000).catch(() => []);
      if (!alive || c.length < 120) return;
      const out: NonNullable<typeof top> = [];
      for (const p of PRESETS) {
        await new Promise((r) => setTimeout(r, 0));
        const b = backtest(c, parseRules(p.rules).rules, fee);
        out.push({ ...p, ret: b.metrics.totalReturn, win: b.metrics.winRate, trades: b.metrics.trades });
      }
      if (alive) setTop(out.sort((a, b) => b.ret - a.ret));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, tf]);

  const deploy = () => {
    const m = parseFloat(depMargin);
    if (!parsed.rules.entry.length) return toast("Add entry rules first", undefined, "error");
    if (!(m >= 10)) return toast("Margin must be at least 10 USDT", undefined, "error");
    if (!pro && deployed.length >= 1) return toast("Free plan can run 1 live strategy", "Upgrade to deploy more", "error");
    updateSettings({ deployed: [...deployed, { id: newId(), name: name.trim() || "My strategy", rules, symbol: symbol.toUpperCase(), tf, margin: m, leverage: depLev, startedAt: Date.now(), trades: 0, pnl: 0 }] });
    toast(`🚀 ${name} deployed`, `Paper-trading ${symbol.toUpperCase()} ${tf} — checks every closed candle${settings.telegram?.token ? ", signals go to Telegram" : ""}`);
  };
  const stop = (id: string) => { updateSettings({ deployed: deployed.filter((d) => d.id !== id) }); toast("Strategy stopped"); };
  const doImport = () => {
    const t = importTxt.trim();
    if (!t) return;
    try {
      const j = JSON.parse(t);
      setRules(j.rules || ""); setName(j.name || "Imported strategy"); if (j.symbol) setSymbol(String(j.symbol).toUpperCase()); if (j.tf) setTf(j.tf);
    } catch { setRules(t); setName("Imported strategy"); }
    setImportOpen(false); setImportTxt(""); toast("Strategy imported", "Run the backtest to check it");
  };
  const exportJson = () => { navigator.clipboard?.writeText(JSON.stringify({ name, rules, symbol: symbol.toUpperCase(), tf }, null, 2)); toast("Copied as JSON", "Share it — anyone can Import it"); };

  const run = async () => {
    if (!parsed.rules.entry.length) return toast("Add at least one entry rule", "e.g. “Buy when RSI crosses above 30”", "error");
    if (!resolveCoin(symbol)) return toast("Unknown coin", symbol, "error");
    setBusy(true);
    setMulti(null);
    const c = await getCandles(symbol.toUpperCase(), tf, bars);
    setCandles(c.slice(60));
    await new Promise((r) => setTimeout(r, 30));
    setRes(backtest(c, parsed.rules, fee));
    setBusy(false);
  };
  useEffect(() => { run(); /* first run with the default preset */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runMulti = async () => {
    setMultiBusy(true);
    const out: NonNullable<typeof multi> = [];
    for (const c of COINS.slice(0, 12)) {
      const k = await getCandles(c.symbol, tf, bars);
      const r = backtest(k, parsed.rules, fee);
      out.push({ symbol: c.symbol, ret: r.metrics.totalReturn, win: r.metrics.winRate, dd: r.metrics.maxDrawdown, trades: r.metrics.trades, pf: r.metrics.profitFactor });
      setMulti([...out].sort((a, b) => b.ret - a.ret));
      await new Promise((x) => setTimeout(x, 10));
    }
    setMultiBusy(false);
  };

  const save = () => {
    if (!res) return;
    const r = saveStrategy({ name: name.trim() || "My strategy", rules, symbol: symbol.toUpperCase(), tf, stats: { ret: res.metrics.totalReturn, win: res.metrics.winRate, dd: res.metrics.maxDrawdown, trades: res.metrics.trades } });
    if (r.ok) toast("Strategy saved", name); else toast("Can't save", r.error, "error");
  };

  const m = res?.metrics;
  return (
    <div>
      <div className="grid gap-5 xl:grid-cols-[290px_minmax(0,1fr)]">
        {/* ---------- sidebar ---------- */}
        <aside className="space-y-3">
          <div className="card p-4">
            <div className="flex items-center gap-2 text-[15px] font-semibold text-[#5EC8FF]"><Activity size={16} /> Portfolio</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div><div className="label text-[9.5px]">Active</div><div className="num mt-0.5 font-mono text-lg text-bull">{deployed.length}</div></div>
              <div><div className="label text-[9.5px]">Paper PnL</div><div className={cn("num mt-0.5 font-mono text-lg", depPnl >= 0 ? "text-bull" : "text-bear")}>{pct(depMarginSum ? (depPnl / depMarginSum) * 100 : 0)}</div></div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setName("New strategy"); setRules("Buy when "); setRes(null); }} className="btn-ghost h-10"><Plus size={15} /> New</button>
            <button onClick={() => setImportOpen((o) => !o)} className="btn-ghost h-10"><Upload size={15} /> Import</button>
          </div>
          {importOpen && (
            <div className="card space-y-2 p-3">
              <textarea value={importTxt} onChange={(e) => setImportTxt(e.target.value)} rows={4} placeholder='Paste rules text or JSON {"name","rules","symbol","tf"}' className="input resize-none font-mono text-xs" />
              <button onClick={doImport} className="btn-primary h-9 w-full text-xs">Import</button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-1">
            <button onClick={() => setSide("top")} className={cn("tab", side === "top" && "tab-on")}>Top performers</button>
            <button onClick={() => setSide("mine")} className={cn("tab", side === "mine" && "tab-on")}>My strategies</button>
          </div>
          {side === "top" ? (
            <div className="space-y-1.5">
              <div className="label px-1 text-[9.5px]">Ranked on {symbol.toUpperCase()} · {tf} · last 1,000 candles</div>
              {(top ?? []).map((p, i) => (
                <button key={p.name} onClick={() => { setRules(p.rules); setName(p.name); }} className={cn("card w-full p-3 text-left transition hover:border-mint/30", name === p.name && "border-mint/40 bg-mint/[0.04]")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[13px] font-medium text-white"><span className="font-mono text-[11px] text-mute">#{i + 1}</span>{p.name}</span>
                    <span className={cn("num font-mono text-[12px]", p.ret >= 0 ? "text-bull" : "text-bear")}>{pct(p.ret, 1)}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-mute">{p.tag} · {p.trades} trades · {p.win.toFixed(0)}% win</div>
                </button>
              ))}
              {!top && [0, 1, 2, 3].map((k) => <div key={k} className="skeleton h-14" />)}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="label px-1 text-[9.5px]">Drafts and live · {strategies.length}{!pro ? " / 3" : ""} saved</div>
              {deployed.map((d) => (
                <div key={d.id} className="card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-white">{d.name}</span>
                    <span className="flex items-center gap-1 rounded bg-bull/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-bull"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-bull" />LIVE</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-mute"><span>{d.symbol} · {d.tf} · {d.trades} trades · <span className={d.pnl >= 0 ? "text-bull" : "text-bear"}>{d.pnl >= 0 ? "+" : ""}{d.pnl.toFixed(2)}</span></span><button onClick={() => stop(d.id)} className="text-bear hover:underline">Stop</button></div>
                </div>
              ))}
              {strategies.map((s) => (
                <div key={s.id} className="card flex items-center gap-2 p-3">
                  <button onClick={() => { setRules(s.rules); setName(s.name); setSymbol(s.symbol); setTf(s.tf as Timeframe); }} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2"><span className="truncate text-[13px] text-white hover:text-mint">{s.name}</span><span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-mute">DRAFT</span></div>
                    <div className="text-[11px] text-mute">{s.symbol} · {s.tf} · {s.stats?.ret !== undefined ? pct(s.stats.ret, 1) : ""} · {s.stats?.trades ?? 0} trades</div>
                  </button>
                  <button onClick={() => deleteStrategy(s.id)} className="rounded-md p-1.5 text-mute hover:bg-bear/10 hover:text-bear"><Trash2 size={14} /></button>
                </div>
              ))}
              {!strategies.length && !deployed.length && <p className="card p-4 text-[12.5px] italic text-mute">Nothing here yet. Pick a top performer, or press New to build your own.</p>}
            </div>
          )}
        </aside>

        {/* ---------- workspace ---------- */}
        <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOGE", "PAXG"].map((c) => (
          <button key={c} onClick={() => setSymbol(c)} className={cn("rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition", symbol.toUpperCase() === c ? "bg-white text-void-950" : "bg-white/[0.04] text-white/80 hover:bg-white/10 hover:text-white")}>{c}</button>
        ))}
        <div className="ml-auto flex rounded-xl bg-white/[0.04] p-1">{TIMEFRAMES.map((t) => <button key={t.id} onClick={() => setTf(t.id)} className={cn("tab", tf === t.id && "tab-on")}>{t.label}</button>)}</div>
      </div>
      <div className="grid gap-5 min-[1700px]:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-5">
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-medium text-white"><FlaskConical size={15} className="text-mint" /> Strategy builder</span>
              <button onClick={exportJson} className="chip text-[10.5px] hover:text-white"><Copy size={11} /> Export</button>
            </div>
            <label className="mt-4 block">
              <span className="label">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} className="input mt-1 h-10" />
            </label>
            <label className="mt-3 block">
              <span className="label flex items-center gap-1.5"><Wand2 size={11} /> Rules in plain English</span>
              <textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={5} className="input mt-1 resize-none font-mono text-[12.5px] leading-relaxed" />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="label text-[9.5px]">Coin</span>
                <input list="coins" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="input mt-1 h-9 font-mono" />
                <datalist id="coins">{COINS.map((c) => <option key={c.symbol} value={c.symbol}>{c.name}</option>)}</datalist>
              </label>
              <label className="block">
                <span className="label text-[9.5px]">Timeframe</span>
                <select value={tf} onChange={(e) => setTf(e.target.value as Timeframe)} className="input mt-1 h-9">{TIMEFRAMES.map((t) => <option key={t.id} value={t.id}>{t.label} · {t.style}</option>)}</select>
              </label>
              <label className="block">
                <span className="label text-[9.5px]">History</span>
                <select value={bars} onChange={(e) => setBars(+e.target.value)} className="input mt-1 h-9">{[300, 500, 1000].map((b) => <option key={b} value={b}>{b} candles</option>)}</select>
              </label>
              <label className="block">
                <span className="label text-[9.5px]">Fee per side</span>
                <select value={fee} onChange={(e) => setFee(+e.target.value)} className="input mt-1 h-9">{[0, 0.04, 0.075, 0.1, 0.2].map((b) => <option key={b} value={b}>{b}%</option>)}</select>
              </label>
            </div>
            <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
              <button onClick={run} disabled={busy} className="btn-primary h-10">{busy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Run backtest</button>
              <button onClick={save} disabled={!res} className="btn-ghost h-10" title="Save strategy"><Save size={15} /></button>
            </div>
            <div className="mt-4 rounded-xl border border-mint/20 bg-mint/[0.04] p-3">
              <div className="flex items-center gap-2 text-[13px] font-medium text-white"><Rocket size={14} className="text-mint" /> Deploy to paper trading</div>
              {liveHere ? (
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-bull"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-bull" /> Live on {liveHere.symbol} {liveHere.tf} · {liveHere.trades} trades</span>
                  <button onClick={() => stop(liveHere.id)} className="btn-ghost h-8 px-3 text-xs"><Square size={12} /> Stop</button>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-[11.5px] text-mute">Runs these rules on every closed {tf} candle of {symbol.toUpperCase()} and opens / closes paper trades automatically{settings.telegram?.token ? " — with Telegram alerts" : ""}.</p>
                  <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <input value={depMargin} onChange={(e) => setDepMargin(e.target.value)} className="input h-9 font-mono text-xs" placeholder="Margin USDT" />
                    <select value={depLev} onChange={(e) => setDepLev(+e.target.value)} className="input h-9 text-xs">{[1, 2, 3, 5, 10].map((l) => <option key={l} value={l}>{l}×</option>)}</select>
                    <button onClick={deploy} className="btn-primary h-9 px-3 text-xs"><Rocket size={13} /> Deploy</button>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card p-5">
            <div className="label">What CoinLens understood</div>
            <ul className="mt-2 space-y-1.5">
              {parsed.understood.map((u) => <li key={u} className="flex gap-2 text-[13px] text-white/85"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-mint" /> {u}</li>)}
              {parsed.ignored.map((u) => <li key={u} className="flex gap-2 text-[13px] text-hold"><AlertTriangle size={15} className="mt-0.5 shrink-0" /> Didn&apos;t understand “{u}”</li>)}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-mute">Understands RSI, Stoch RSI, EMA/SMA crosses, price vs MA, MACD, Bollinger, Supertrend, ADX, volume spikes, N-bar breakouts and “CoinLens AI says long/short”. Exits: stop loss %/ATR, take profit %/ATR/R, trailing stop %, max bars.</p>
          </div>

        </div>

        <div className="min-w-0 space-y-5">
          {m ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  ["Net return", pct(m.totalReturn), m.totalReturn >= 0 ? "text-bull" : "text-bear"],
                  ["Buy & hold", pct(m.buyHold), m.buyHold >= 0 ? "text-bull" : "text-bear"],
                  ["Win rate", `${m.winRate.toFixed(0)}%`, m.winRate >= 50 ? "text-bull" : "text-white"],
                  ["Trades", String(m.trades), "text-white"],
                  ["Profit factor", Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : "∞", m.profitFactor >= 1 ? "text-bull" : "text-bear"],
                  ["Max drawdown", `-${m.maxDrawdown.toFixed(1)}%`, "text-bear"],
                  ["Sharpe", m.sharpe.toFixed(2), m.sharpe >= 1 ? "text-bull" : "text-white"],
                  ["Expectancy", pct(m.expectancy), m.expectancy >= 0 ? "text-bull" : "text-bear"],
                ].map(([a, b, c]) => (
                  <div key={a} className="card p-4">
                    <div className="label text-[9.5px]">{a}</div>
                    <div className={cn("num mt-1 font-mono text-xl", c)}>{b}</div>
                  </div>
                ))}
              </div>
              <div className="card p-4">
                <div className="mb-2 flex items-center justify-between px-1">
                  <h3 className="text-sm font-medium text-white">Equity curve <span className="text-mute">· 10,000 USDT start</span></h3>
                  <div className="flex gap-3 text-[11px] text-mute"><span className="flex items-center gap-1"><i className="h-0.5 w-3 bg-mint" /> strategy</span><span className="flex items-center gap-1"><i className="h-0.5 w-3 bg-iris-soft" /> buy &amp; hold</span></div>
                </div>
                <EquityChart equity={res!.equity} hold={res!.hold} />
              </div>
              <div className="card p-4">
                <h3 className="mb-2 px-1 text-sm font-medium text-white">Trades on the chart <span className="text-mute">· {symbol} {tf}</span></h3>
                <TradesChart candles={candles} markers={res!.markers} />
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[["Avg win", pct(m.avgWin)], ["Avg loss", pct(m.avgLoss)], ["Best trade", pct(m.best)], ["Worst trade", pct(m.worst)], ["Avg bars held", m.avgBars.toFixed(1)], ["Time in market", `${m.exposure.toFixed(0)}%`]].map(([a, b]) => (
                  <div key={a} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3"><div className="label text-[9px]">{a}</div><div className="num mt-0.5 font-mono text-sm text-white">{b}</div></div>
                ))}
              </div>
              <div className="card overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="border-b border-white/[0.06] text-left text-xs text-mute">
                    <tr><th className="px-4 py-3 font-medium">#</th><th className="px-3 py-3 font-medium">Entry</th><th className="px-3 py-3 font-medium">Exit</th><th className="px-3 py-3 text-right font-medium">Entry px</th><th className="px-3 py-3 text-right font-medium">Exit px</th><th className="px-3 py-3 font-medium">Reason</th><th className="px-3 py-3 text-right font-medium">P&amp;L</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04] font-mono text-xs">
                    {[...res!.trades].reverse().slice(0, 50).map((t, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2.5 text-mute">{res!.trades.length - i}</td>
                        <td className="px-3 py-2.5 text-white/80">{new Date(t.entryTime * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="px-3 py-2.5 text-white/80">{new Date(t.exitTime * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="num px-3 py-2.5 text-right text-white">{fmtPrice(t.entry)}</td>
                        <td className="num px-3 py-2.5 text-right text-white">{fmtPrice(t.exit)}</td>
                        <td className="px-3 py-2.5 font-sans text-mute">{t.reason}</td>
                        <td className={cn("num px-3 py-2.5 text-right", t.pnlPct >= 0 ? "text-bull" : "text-bear")}>{pct(t.pnlPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!res!.trades.length && <p className="p-6 text-center text-sm text-mute">No trades triggered on this history. Loosen the entry rules or try another coin / timeframe.</p>}
              </div>
              <div className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-medium text-white">Robustness check — top 12 coins</h3>
                    <p className="text-xs text-mute">Same rules, same timeframe, twelve markets. A real edge should work on more than one chart.</p>
                  </div>
                  {pro ? (
                    <button onClick={runMulti} disabled={multiBusy} className="btn-ghost">{multiBusy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Run on 12 coins</button>
                  ) : (
                    <Link href="/settings?tab=plan" className="btn-ghost"><Crown size={15} className="text-hold" /> Pro feature</Link>
                  )}
                </div>
                {multi && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {multi.map((r) => (
                      <div key={r.symbol} className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 font-mono text-xs">
                        <span className="font-sans text-sm text-white">{r.symbol}</span>
                        <span className="text-mute">{r.trades} tr · {r.win.toFixed(0)}% win</span>
                        <span className={r.ret >= 0 ? "text-bull" : "text-bear"}>{pct(r.ret, 1)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="card grid h-80 place-items-center"><Loader2 className="animate-spin text-mint" /></div>
          )}
        </div>
      </div>
        </div>
      </div>
    </div>
  );
}
