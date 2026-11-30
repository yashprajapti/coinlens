"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Bell, BellRing, Send, Trash2, Bot, Check, CreditCard, Crown, KeyRound, Loader2, Radar, Settings as Cog, ShieldCheck, SlidersHorizontal, Smartphone, User, X, Zap } from "lucide-react";
import { currentPush, disablePush, enablePush } from "@/lib/push";
import { deltaBalance, getDelta, setDelta, type DeltaCreds } from "@/lib/deltaTrade";
import { PricingCards } from "@/components/landing/Sections";
import { PageHeader } from "@/components/terminal/Shell";
import { toast } from "@/components/ui/Toast";
import { TIMEFRAMES, type Timeframe } from "@/lib/coins";
import { PLANS } from "@/lib/plans";
import { DEFAULT_AUTO, DEFAULT_RISK, PLAN_LIMITS, useApp, type Plan } from "@/lib/store";
import { BOT, DEFAULT_TG, SERVER_ALERTS, sendTelegram, type TelegramCfg } from "@/lib/telegram";
import { cn } from "@/lib/utils";

const TABS = [["profile", "Profile", User], ["plan", "Plan & billing", CreditCard], ["trading", "Trading & risk", SlidersHorizontal], ["alerts", "Alerts & notifications", Bell], ["ai", "AI copilot", Bot]] as const;

export default function SettingsPage() {
  const { user, mode, settings, updateSettings, updateProfile, setPlan, usage, remaining } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("profile");
  const risk = { ...DEFAULT_RISK, ...(settings.risk || {}) };
  const setRisk = (p: Partial<typeof risk>) => updateSettings({ risk: { ...risk, ...p } });
  const [name, setName] = useState(user?.name ?? "");
  const [key, setKey] = useState(settings.geminiKey);
  const [checkout, setCheckout] = useState<Plan | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab");
    if (t && TABS.some(([k]) => k === t)) setTab(t as any);
  }, []);
  useEffect(() => setName(user?.name ?? ""), [user?.name]);
  if (!user) return null;
  const lim = PLAN_LIMITS[user.plan];

  return (
    <div className="max-w-5xl">
      <PageHeader icon={Cog} title="Settings" sub={mode === "cloud" ? "Your settings sync to your account on every device." : "Demo mode — settings are saved in this browser."} />
      <div className="mb-6 flex flex-wrap gap-1 rounded-xl bg-white/[0.04] p-1 sm:inline-flex">
        {TABS.map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("tab flex items-center gap-1.5", tab === k && "tab-on")}><I size={13} /> {l}</button>
        ))}
      </div>

      {tab === "profile" && <SystemStatus />}
      {tab === "profile" && (
        <div className="card max-w-xl space-y-4 p-6">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-mint to-iris text-lg font-semibold text-void-950">{user.name.split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase()}</span>
            <div>
              <div className="font-medium text-white">{user.name}</div>
              <div className="text-sm text-mute">{user.email}</div>
              <div className="mt-1 text-[11px] text-mute">Member since {new Date(user.joined).toLocaleDateString(undefined, { month: "long", year: "numeric" })} · {mode === "cloud" ? "Cloud account" : "Local demo account"}</div>
            </div>
          </div>
          <label className="block">
            <span className="label">Display name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="input mt-1 h-10" />
          </label>
          <label className="block">
            <span className="label">Email</span>
            <input value={user.email} disabled className="input mt-1 h-10 opacity-60" />
          </label>
          <button onClick={() => { if (name.trim().length < 2) return toast("Name is too short", undefined, "error"); updateProfile({ name: name.trim() }); toast("Profile saved"); }} className="btn-primary">Save profile</button>
        </div>
      )}

      {tab === "plan" && (
        <div className="space-y-6">
          <div className="card grid gap-4 p-5 sm:grid-cols-4">
            <div><div className="label">Current plan</div><div className="mt-1 flex items-center gap-2 text-xl font-semibold text-white">{user.plan !== "Free" && <Crown size={18} className="text-hold" />}{user.plan}</div></div>
            {[["AI setups today", "setups", lim.setups], ["Copilot messages today", "chats", lim.chats]].map(([l, k, max]) => {
              const used = usage.day === new Date().toISOString().slice(0, 10) ? usage[k as "setups" | "chats"] : 0;
              return (
                <div key={k as string} className="sm:col-span-1">
                  <div className="label">{l as string}</div>
                  <div className="num mt-1 font-mono text-white">{used} / {Number.isFinite(max as number) ? max : "∞"}</div>
                  {Number.isFinite(max as number) && <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-mint" style={{ width: `${Math.min(100, (used / (max as number)) * 100)}%` }} /></div>}
                </div>
              );
            })}
            <div><div className="label">Remaining</div><div className="mt-1 text-sm text-white">{Number.isFinite(remaining("setups")) ? `${remaining("setups")} setups` : "Unlimited"}</div></div>
          </div>
          <PricingCards current={user.plan} onPick={(p) => setCheckout(p)} />
          <p className="text-xs text-mute">Billing is simulated in this build — switching plans is instant and no payment is taken.</p>
        </div>
      )}

      {tab === "trading" && (
        <div className="card max-w-xl space-y-5 p-6">
          <label className="block">
            <span className="label">Default timeframe</span>
            <div className="mt-2 flex rounded-xl bg-white/[0.04] p-1">
              {TIMEFRAMES.map((t) => <button key={t.id} onClick={() => updateSettings({ defaultTf: t.id as Timeframe })} className={cn("tab flex-1", settings.defaultTf === t.id && "tab-on")}>{t.label}<span className="ml-1 hidden text-mute sm:inline">· {t.style}</span></button>)}
            </div>
          </label>
          <div className="block">
            <span className="label">Market data &amp; charts</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([["binance", "Binance", "Spot · 400+ coins · live WebSocket"], ["delta", "Delta Exchange", "India perpetuals (BTCUSD, ETHUSD…) · falls back to Binance"]] as const).map(([k, l, d]) => (
                <button key={k} onClick={() => updateSettings({ exchange: k })} className={cn("rounded-xl border p-3 text-left transition", settings.exchange === k ? "border-mint/50 bg-mint/[0.06]" : "border-white/[0.07] hover:border-white/20")}>
                  <div className="text-sm font-medium text-white">{l}</div>
                  <div className="mt-0.5 text-[11px] text-mute">{d}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-mint/20 bg-mint/[0.03] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-white"><ShieldCheck size={16} className="text-mint" /> Risk manager</div>
            <p className="mt-1 text-xs text-mute">Sizes every setup in rupees so a stop-out loses exactly what you chose, and locks trading on a bad day.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block"><span className="label text-[9.5px]">Trading capital (₹)</span><input className="input mt-1 h-10 font-mono" inputMode="numeric" value={risk.capitalInr} onChange={(e) => setRisk({ capitalInr: Math.max(0, +e.target.value.replace(/[^0-9]/g, "") || 0) })} /></label>
              <label className="block"><span className="label text-[9.5px]">USD → INR</span><input className="input mt-1 h-10 font-mono" inputMode="decimal" value={risk.usdInr} onChange={(e) => setRisk({ usdInr: +e.target.value || 88 })} /></label>
            </div>
            <label className="mt-4 block">
              <span className="label">Risk per trade · {risk.riskPct}% = ₹{Math.round((risk.capitalInr * risk.riskPct) / 100).toLocaleString("en-IN")}</span>
              <input type="range" min={0.25} max={3} step={0.25} value={risk.riskPct} onChange={(e) => { setRisk({ riskPct: +e.target.value }); updateSettings({ riskPct: +e.target.value }); }} className="mt-3 w-full accent-[#2EF2C8]" />
            </label>
            <label className="mt-3 block">
              <span className="label">Daily loss limit · {risk.dailyLossPct}% — trading locks for the day after this</span>
              <input type="range" min={1} max={10} step={0.5} value={risk.dailyLossPct} onChange={(e) => setRisk({ dailyLossPct: +e.target.value })} className="mt-3 w-full accent-[#2EF2C8]" />
            </label>
            <label className="mt-3 block">
              <span className="label">Max open trades · {risk.maxOpen}</span>
              <input type="range" min={1} max={10} value={risk.maxOpen} onChange={(e) => setRisk({ maxOpen: +e.target.value })} className="mt-3 w-full accent-[#2EF2C8]" />
            </label>
            <label className="mt-3 flex items-center justify-between rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.05]">
              <div><div className="text-sm text-white">Correlation guard</div><div className="text-xs text-mute">Blocks a 3rd same-direction altcoin trade — alts move together.</div></div>
              <input type="checkbox" checked={risk.correlationGuard} onChange={(e) => setRisk({ correlationGuard: e.target.checked })} className="h-5 w-5 accent-[#2EF2C8]" />
            </label>
          </div>
          <DeltaCard />
          <label className="block">
            <span className="label">Default leverage · {settings.leverage}×</span>
            <input type="range" min={1} max={20} value={settings.leverage} onChange={(e) => updateSettings({ leverage: +e.target.value })} className="mt-3 w-full accent-[#2EF2C8]" />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/[0.05]">
            <div><div className="text-sm text-white">Cinematic intro</div><div className="text-xs text-mute">Play the boot sequence on the home page once per session.</div></div>
            <input type="checkbox" checked={settings.intro} onChange={(e) => { updateSettings({ intro: e.target.checked }); try { e.target.checked ? sessionStorage.removeItem("coinlens:intro") : sessionStorage.setItem("coinlens:intro", "1"); } catch {} }} className="h-5 w-5 accent-[#2EF2C8]" />
          </label>
        </div>
      )}

      {tab === "alerts" && <AlertsTab />}

      {tab === "ai" && <ClaudeKeyCard />}
      {tab === "ai" && (
        <div className="card max-w-xl space-y-4 p-6">
          <div className="flex gap-3">
            <KeyRound className="mt-0.5 shrink-0 text-mint" size={18} />
            <p className="text-sm text-mute">The copilot always computes answers with the CoinLens engine. Add a free <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-mint">Google Gemini API key</a> to have those facts written up conversationally. The key stays in this browser only.</p>
          </div>
          <input value={key} onChange={(e) => setKey(e.target.value.trim())} placeholder="AIza…" className="input h-10 font-mono" type="password" />
          <div className="flex gap-2">
            <button onClick={() => { updateSettings({ geminiKey: key }); toast(key ? "Gemini key saved" : "Gemini key removed"); }} className="btn-primary">Save key</button>
            {settings.geminiKey && <button onClick={() => { setKey(""); updateSettings({ geminiKey: "" }); toast("Gemini key removed"); }} className="btn-ghost">Remove</button>}
          </div>
          <p className="text-[11px] text-mute">Gemini is the free fallback. If the site owner set GEMINI_API_KEY on the server, the copilot uses it automatically.</p>
        </div>
      )}

      <AnimatePresence>
        {checkout && (
          <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 px-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setCheckout(null)}>
            <motion.div initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 10 }} className="w-full max-w-sm rounded-2xl border border-white/10 bg-void-850 p-6" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium text-white">Switch to {checkout}</h3>
                <button onClick={() => setCheckout(null)} className="text-mute hover:text-white"><X size={18} /></button>
              </div>
              <div className="mt-4 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/[0.06]">
                <div className="flex items-end justify-between"><span className="text-sm text-mute">{checkout} plan</span><span className="text-2xl font-semibold text-white">₹{PLANS.find((p) => p.id === checkout)!.price.toLocaleString("en-IN")}<span className="text-sm text-mute">/mo</span></span></div>
                <ul className="mt-3 space-y-1.5">{PLANS.find((p) => p.id === checkout)!.features.slice(0, 4).map((f) => <li key={f} className="flex gap-2 text-xs text-white/80"><Check size={13} className="text-mint" /> {f}</li>)}</ul>
              </div>
              <p className="mt-3 text-xs text-mute">Demo billing: the plan changes instantly and nothing is charged.</p>
              <button onClick={() => { setPlan(checkout); toast(`You're on ${checkout} now`, checkout === "Free" ? "Limits are back to the Free plan." : "All limits lifted — enjoy."); setCheckout(null); }} className="btn-primary mt-5 w-full">Confirm {checkout}</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DeltaCard() {
  const [c, setC] = useState<DeltaCreds>({ key: "", secret: "", env: "testnet" });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bal, setBal] = useState<string>("");
  useEffect(() => { const d = getDelta(); if (d) { setC(d); setSaved(true); } }, []);
  const save = () => { setDelta(c); setSaved(true); toast("Delta keys saved in this browser only"); };
  const test = async () => {
    setBusy(true); setBal("");
    const r = await deltaBalance(c).catch((e) => ({ ok: false, error: String(e) }));
    setBusy(false);
    if (!r.ok) return toast("Delta said no", r.error, "error");
    setBal(r.balances.length ? r.balances.map((b: any) => `${b.asset} ${b.available.toFixed(2)}`).join(" · ") : "Connected — wallet is empty");
  };
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-white"><Zap size={15} className="text-hold" /> Delta Exchange one-click <span className="chip text-[10px] text-hold">beta</span></div>
      <p className="mt-1 text-xs text-mute">Send a setup to Delta with stop-loss, TP1 (50%) and TP2 in one tap. Create the API key with <b className="text-white">trading permission only — never withdrawals</b>. Keys stay in this browser; they are never saved to your account.</p>
      <div className="mt-3 flex rounded-xl bg-white/[0.04] p-1">
        {(["testnet", "live"] as const).map((e) => <button key={e} onClick={() => setC({ ...c, env: e })} className={cn("tab flex-1", c.env === e && "tab-on", e === "live" && c.env === "live" && "text-bear")}>{e === "testnet" ? "Testnet (practice)" : "Live (real money)"}</button>)}
      </div>
      <div className="mt-3 grid gap-2">
        <input className="input h-10 font-mono text-xs" placeholder="API key" value={c.key} onChange={(e) => setC({ ...c, key: e.target.value.trim() })} />
        <input className="input h-10 font-mono text-xs" type="password" placeholder="API secret" value={c.secret} onChange={(e) => setC({ ...c, secret: e.target.value.trim() })} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={save} disabled={!c.key || !c.secret} className="btn-primary h-9 text-sm">Save</button>
        <button onClick={test} disabled={busy || !c.key || !c.secret} className="btn-ghost h-9 text-sm">{busy ? <Loader2 size={14} className="animate-spin" /> : "Test connection"}</button>
        {saved && <button onClick={() => { setDelta(null); setC({ key: "", secret: "", env: "testnet" }); setSaved(false); setBal(""); }} className="btn-ghost h-9 text-sm">Remove keys</button>}
      </div>
      {bal && <p className="mt-2 font-mono text-[11.5px] text-bull">{bal}</p>}
      <p className="mt-2 text-[11px] text-mute">Get keys: Delta Exchange → Account → API keys. Testnet keys come from the Delta testnet site.</p>
    </div>
  );
}

function AlertsTab() {
  const { settings, updateSettings, refreshSettings, mode, watchlist } = useApp();
  const tg = settings.telegram;
  const auto = { ...DEFAULT_AUTO, ...(settings.auto || {}) };
  const [token, setToken] = useState(tg?.token ?? "");
  const [chat, setChat] = useState(tg?.chatId ?? "");
  const [busy, setBusy] = useState(false);
  const [adv, setAdv] = useState(!!tg?.token);
  const [pushState, setPushState] = useState<"unknown" | "on" | "off">("unknown");
  const [waitLink, setWaitLink] = useState(false);
  const save = (p: Partial<TelegramCfg>) => updateSettings({ telegram: { ...DEFAULT_TG, ...tg, ...p } });
  const setAuto = (p: Partial<typeof auto>) => updateSettings({ auto: { ...auto, ...p } });
  const connected = !!tg?.chatId && (!!tg?.token || !!BOT);
  useEffect(() => { currentPush().then((s) => setPushState(s && (settings.push || []).some((x: any) => x.endpoint === s.endpoint) ? "on" : "off")); }, [settings.push]);
  // after tapping "Connect Telegram", pull the chat id the bot saved on the server
  useEffect(() => {
    if (!waitLink) return;
    const iv = setInterval(() => refreshSettings(), 3000);
    const stop = setTimeout(() => setWaitLink(false), 150000);
    return () => { clearInterval(iv); clearTimeout(stop); };
  }, [waitLink, refreshSettings]);
  useEffect(() => { if (waitLink && tg?.linked && tg?.chatId) { setWaitLink(false); toast("Telegram connected", "You'll get alerts on your phone"); } }, [tg?.linked, tg?.chatId, waitLink]);

  const connectBot = () => {
    const code = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "").slice(0, 24);
    save({ linkCode: code, linked: false, token: "" });
    setWaitLink(true);
    window.open(`https://t.me/${BOT}?start=${code}`, "_blank");
  };
  const test = async () => {
    setBusy(true);
    const cfg = adv ? { ...DEFAULT_TG, ...tg, token: token.trim(), chatId: chat.trim() } : { ...DEFAULT_TG, ...tg };
    if (adv) save({ token: token.trim(), chatId: chat.trim() });
    const r = await sendTelegram(cfg, "✅ <b>CoinLens connected!</b>\nSetups, TP1 / stop updates and price alerts will arrive here.");
    setBusy(false);
    r.ok ? toast("Test message sent", "Check your Telegram") : toast("Telegram said no", r.error, "error");
  };
  const pushOn = async () => {
    const r = await enablePush();
    if (!r.ok || !r.sub) return toast("Couldn't turn on notifications", r.error, "error");
    const list = (settings.push || []).filter((x: any) => x.endpoint !== r.sub!.endpoint);
    updateSettings({ push: [...list, { ...r.sub, device: navigator.userAgent.slice(0, 80), at: Date.now() }] });
    const t = await fetch("/api/push/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: r.sub }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    setPushState("on");
    t.ok ? toast("Notifications on", "A test notification was sent to this device") : toast("Saved — but the test didn't arrive", t.error, "error");
  };
  const pushOff = async () => {
    const ep = await disablePush();
    updateSettings({ push: (settings.push || []).filter((x: any) => x.endpoint !== ep) });
    setPushState("off");
  };
  const coinChoices = [...new Set([...DEFAULT_AUTO.coins, ...watchlist])];

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* 24/7 setup alerts */}
      <div className="card space-y-4 p-6 lg:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          <Radar size={17} className="text-mint" /><span className="font-medium text-white">Automatic setup alerts</span>
          <span className={cn("chip text-[10px]", SERVER_ALERTS ? "border-bull/30 text-bull" : "text-hold")}>{SERVER_ALERTS ? "24/7 server scanner" : "while CoinLens is open"}</span>
          <label className="ml-auto flex items-center gap-2 text-sm text-white/85">On<input type="checkbox" checked={auto.enabled} onChange={(e) => setAuto({ enabled: e.target.checked })} className="h-4 w-4 accent-[#2EF2C8]" /></label>
        </div>
        <p className="text-[12.5px] text-mute">You don&apos;t set any levels — the engine watches your coins and messages you the moment a validated setup fires on any timeframe you pick (30m → 1D) (entry, stop-loss, TP1, TP2), then again when TP1, TP2 or the stop is hit.</p>
        <div>
          <div className="label mb-2">Coins</div>
          <div className="flex flex-wrap gap-1.5">
            {coinChoices.map((c) => { const on = auto.coins.includes(c); return <button key={c} onClick={() => setAuto({ coins: on ? auto.coins.filter((x) => x !== c) : [...auto.coins, c] })} className={cn("rounded-lg px-2.5 py-1 text-[12.5px] font-semibold transition", on ? "bg-mint/15 text-mint ring-1 ring-mint/30" : "bg-white/[0.04] text-mute hover:text-white")}>{c}</button>; })}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["30m", "1h", "2h", "4h", "6h", "12h", "1d"] as const).map((t) => { const on = auto.tfs.includes(t); return <button key={t} onClick={() => setAuto({ tfs: on ? auto.tfs.filter((x) => x !== t) : [...auto.tfs, t] })} className={cn("tab", on && "tab-on")}>{t.toUpperCase()}</button>; })}
          <button onClick={() => setAuto({ strongOnly: !auto.strongOnly })} className={cn("tab", auto.strongOnly && "tab-on")}>Strong setups only</button>
        </div>
      </div>

      {/* Telegram */}
      <div className="card space-y-4 p-6">
        <div className="flex items-center gap-2 text-white"><Send size={17} className="text-[#29A9EB]" /> <span className="font-medium">Telegram</span>{connected && <span className="chip border-bull/30 text-[10px] text-bull">connected</span>}</div>
        {BOT && !adv ? (
          <>
            <p className="text-[12.5px] text-mute">One tap: Telegram opens the CoinLens bot, press <b className="text-white">Start</b>, and you&apos;re connected. Messages come only to you — no group.</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={connectBot} disabled={mode !== "cloud"} className="btn-primary">{waitLink ? <><Loader2 size={15} className="animate-spin" /> Waiting for Start…</> : connected ? "Reconnect Telegram" : "Connect Telegram"}</button>
              {connected && <button onClick={test} disabled={busy} className="btn-ghost">{busy ? "Sending…" : "Send test"}</button>}
              {connected && <button onClick={() => save({ chatId: "", linked: false })} className="btn-ghost">Disconnect</button>}
            </div>
            {mode !== "cloud" && <p className="text-[11px] text-hold">Needs a signed-in cloud account.</p>}
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-1 pl-5 text-[12.5px] text-mute">
              <li>In Telegram open <b className="text-white">@BotFather</b> → send <code className="text-mint">/newbot</code> → copy the bot token.</li>
              <li>Open your new bot and press <b className="text-white">Start</b>.</li>
              <li>Get your chat ID from <b className="text-white">@userinfobot</b>.</li>
            </ol>
            <label className="block"><span className="label">Bot token</span><input value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA…" className="input mt-1 h-10 font-mono text-xs" type="password" /></label>
            <label className="block"><span className="label">Chat ID</span><input value={chat} onChange={(e) => setChat(e.target.value)} placeholder="e.g. 548123456" className="input mt-1 h-10 font-mono" /></label>
            <div className="flex gap-2">
              <button onClick={test} disabled={busy || !token || !chat} className="btn-primary">{busy ? "Sending…" : "Save & send test"}</button>
              {tg?.token && <button onClick={() => { setToken(""); setChat(""); save({ token: "", chatId: "" }); }} className="btn-ghost">Disconnect</button>}
            </div>
          </>
        )}
        {BOT && <button onClick={() => setAdv((a) => !a)} className="text-[11.5px] text-mute hover:text-white">{adv ? "← Use the CoinLens bot instead" : "Advanced: use my own bot"}</button>}
        <div className="space-y-2">
          {([["signals", "Setups + TP / stop updates"], ["alerts", "Price alerts"], ["trades", "Paper trade opened / closed"]] as const).map(([k, l]) => (
            <label key={k} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm text-white/85 ring-1 ring-white/[0.05]">{l}<input type="checkbox" checked={!!tg?.[k]} onChange={(e) => save({ [k]: e.target.checked } as any)} className="h-4 w-4 accent-[#2EF2C8]" /></label>
          ))}
        </div>
      </div>

      {/* Phone notifications */}
      <div className="card space-y-4 p-6">
        <div className="flex items-center gap-2 text-white"><Smartphone size={17} className="text-iris" /> <span className="font-medium">Phone notifications</span>{pushState === "on" && <span className="chip border-bull/30 text-[10px] text-bull">on for this device</span>}</div>
        <p className="text-[12.5px] text-mute">Get a notification on this phone or computer — even when CoinLens is closed. No app to install. Turn it on on each device you use.</p>
        <div className="flex flex-wrap gap-2">
          {pushState !== "on" ? <button onClick={pushOn} disabled={mode !== "cloud"} className="btn-primary"><BellRing size={15} /> Turn on notifications</button> : <button onClick={pushOff} className="btn-ghost">Turn off on this device</button>}
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3 text-[11.5px] leading-relaxed text-mute ring-1 ring-white/[0.05]">
          <b className="text-white">Android / desktop:</b> Chrome, Edge or Firefox — just tap the button.<br />
          <b className="text-white">iPhone:</b> Safari → Share → <b className="text-white">Add to Home Screen</b>, open CoinLens from the Home Screen, then tap the button.
        </div>
        <p className="text-[11px] text-mute">{(settings.push || []).length} device{(settings.push || []).length === 1 ? "" : "s"} registered.</p>
      </div>

      {/* price alerts */}
      <div className="card p-6 lg:col-span-2">
        <div className="flex items-center gap-2 font-medium text-white"><Bell size={16} className="text-hold" /> Price alerts <span className="text-sm font-normal text-mute">· set them from any chart</span></div>
        <div className="mt-4 divide-y divide-white/[0.05]">
          {(settings.alerts || []).map((a) => (
            <div key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-14 font-medium text-white">{a.symbol}</span>
              <span className="text-mute">{a.op === "above" ? "above" : "below"}</span>
              <span className="font-mono text-white">${a.price}</span>
              <span className={a.fired ? "chip text-[10px] text-mute" : "chip border-mint/30 text-[10px] text-mint"}>{a.fired ? "triggered" : "active"}</span>
              <button onClick={() => updateSettings({ alerts: settings.alerts.filter((x) => x.id !== a.id) })} className="ml-auto rounded p-1 text-mute hover:text-bear"><Trash2 size={14} /></button>
            </div>
          ))}
          {!(settings.alerts || []).length && <p className="py-4 text-sm text-mute">No price alerts yet. Open a chart and press <span className="text-white">Set alert</span>.</p>}
        </div>
      </div>
    </div>
  );
}

/** Claude key for the copilot — stored only in this browser (never synced to the cloud profile) */
function ClaudeKeyCard() {
  const [k, setK] = useState("");
  const [saved, setSaved] = useState(false);
  const [server, setServer] = useState<boolean | null>(null);
  useEffect(() => { try { const v = localStorage.getItem("coinlens:claudeKey") || ""; setK(v); setSaved(!!v); } catch {} fetch("/api/ai").then((r) => r.json()).then((j) => setServer(!!j.claude)).catch(() => setServer(false)); }, []);
  const save = (v: string) => { try { if (v) localStorage.setItem("coinlens:claudeKey", v); else localStorage.removeItem("coinlens:claudeKey"); } catch {} setSaved(!!v); toast(v ? "Claude key saved in this browser" : "Claude key removed"); };
  return (
    <div className="card mb-4 max-w-xl space-y-4 p-6">
      <div className="flex items-center gap-2 text-white"><KeyRound size={17} className="text-[#D97757]" /> <span className="font-medium">Claude (recommended)</span>{(saved || server) && <span className="chip border-bull/30 text-[10px] text-bull">{server ? "server key active" : "active"}</span>}</div>
      <p className="text-sm text-mute">With Claude connected the copilot answers any question in natural language — news, “why long BTC?”, strategy — using the engine&apos;s live numbers. {server ? "The site already has a server key, so this is optional." : "Get a key at console.anthropic.com → API keys."} Stored only in this browser.</p>
      <input value={k} onChange={(e) => setK(e.target.value.trim())} placeholder="sk-ant-…" className="input h-10 font-mono" type="password" />
      <div className="flex gap-2">
        <button onClick={() => save(k)} className="btn-primary">Save key</button>
        {saved && <button onClick={() => { setK(""); save(""); }} className="btn-ghost">Remove</button>}
      </div>
    </div>
  );
}

/** What the server has configured — so the site owner can see at a glance what's missing before publishing */
function SystemStatus() {
  const [h, setH] = useState<any>(null);
  useEffect(() => { fetch("/api/health").then((r) => r.json()).then(setH).catch(() => setH({})); }, []);
  const rows: [string, boolean | null, string][] = h ? [
    ["User accounts (Supabase)", h.accounts, "NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY"],
    ["Database tables", h.database === "ok" ? true : h.database === "not-configured" ? null : false, h.database === "missing-tables" ? "run supabase/schema.sql in the Supabase SQL editor" : "Supabase project"],
    ["24/7 scanner & alerts", h.serverJobs && h.cronSecret, "SUPABASE_SERVICE_ROLE_KEY + CRON_SECRET"],
    ["AI copilot (Claude)", h.claude, "ANTHROPIC_API_KEY"],
    ["AI fallback (Gemini)", h.gemini, "GEMINI_API_KEY (optional)"],
    ["Telegram bot", h.telegram, "TELEGRAM_BOT_TOKEN"],
    ["Phone push", h.push, "NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY"],
  ] : [];
  return (
    <div className="card mb-4 max-w-xl p-6">
      <div className="flex items-center gap-2 font-medium text-white"><ShieldCheck size={17} className="text-mint" /> System status</div>
      <p className="mt-1 text-[12px] text-mute">Server configuration for this deployment. Keys are set in Vercel → Settings → Environment Variables (values are never shown here).</p>
      <div className="mt-3 space-y-1.5">
        {!h && <div className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />}
        {rows.map(([a, ok, how]) => (
          <div key={a} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2 text-[12.5px]">
            <span className="text-white/85">{a}</span>
            <span className={cn("text-right font-mono text-[11px]", ok ? "text-bull" : ok === null ? "text-mute" : "text-hold")}>{ok ? "✓ ready" : ok === null ? "—" : `missing · ${how}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
