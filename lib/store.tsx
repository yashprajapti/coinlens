"use client";

/**
 * App state.
 * • Cloud mode (Supabase configured + signed in): every change is written to Postgres
 *   (profiles, trades, strategies, setups) and loaded back on any device.
 * • Demo mode: the same data lives in this browser's localStorage, per account.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./cloud";
import { getExchange, setExchange } from "./market";
import { DEFAULT_TG, type TelegramCfg } from "./telegram";
import { newId } from "./utils";
import type { Verdict } from "./engine";
import type { Timeframe } from "./coins";

export type Plan = "Free" | "Pro" | "Elite";
export interface User { id: string; name: string; email: string; plan: Plan; joined: number; avatar?: string }
export interface Trade {
  id: string; symbol: string; side: "LONG" | "SHORT"; tf?: string;
  entry: number; stop?: number | null; tp1?: number | null; tp2?: number | null; tp3?: number | null;
  qty: number; leverage: number; margin: number;
  status: "open" | "closed"; exit?: number | null; pnl?: number | null; reason?: string | null;
  source: "ai" | "manual" | "strategy"; confidence?: number | null; note?: string | null;
  openedAt: number; closedAt?: number | null;
  /** plan execution: TP1 booked (50% closed, stop moved to entry), realised PnL so far, last candle verified */
  tp1Hit?: boolean; booked?: number; checkedAt?: number | null;
}
export interface SavedStrategy { id: string; name: string; rules: string; symbol: string; tf: string; stats: Record<string, any>; createdAt: number }
export interface Setup {
  id: string; symbol: string; tf: string; action: string; confidence: number; score: number;
  entry: number; stop: number; tp1: number; tp2: number; tp3: number; reasons: string[];
  status: "open" | "tp1" | "tp2" | "tp3" | "sl" | "expired"; createdAt: number; resolvedAt?: number | null;
}
export interface PriceAlert { id: string; symbol: string; op: "above" | "below"; price: number; note?: string; created: number; fired?: number | null }
export interface DeployedStrategy { id: string; name: string; rules: string; symbol: string; tf: string; margin: number; leverage: number; lastBar?: number; startedAt: number; trades: number; pnl: number }
export interface JournalDay { pnl: number; note: string; mood?: "great" | "ok" | "bad" }
export interface AutoAlerts { enabled: boolean; coins: string[]; tfs: string[]; strongOnly: boolean }
export interface RiskCfg { capitalInr: number; usdInr: number; riskPct: number; dailyLossPct: number; maxOpen: number; correlationGuard: boolean }
export interface Settings { defaultTf: Timeframe; riskPct: number; leverage: number; geminiKey: string; intro: boolean; exchange: "binance" | "delta"; telegram: TelegramCfg; alerts: PriceAlert[]; deployed: DeployedStrategy[]; journal: Record<string, JournalDay>; auto: AutoAlerts; push: any[]; risk: RiskCfg }
export const DEFAULT_AUTO: AutoAlerts = { enabled: true, coins: ["BTC", "ETH", "BNB", "SOL", "XRP", "ADA", "DOGE", "AVAX", "LINK", "DOT"], tfs: ["1h", "2h", "4h", "6h", "12h", "1d"], strongOnly: false };
export const DEFAULT_RISK: RiskCfg = { capitalInr: 50000, usdInr: 88, riskPct: 1, dailyLossPct: 3, maxOpen: 3, correlationGuard: true };
export interface Usage { day: string; setups: number; chats: number }
type SyncStatus = "idle" | "saving" | "saved" | "error";

export const PLAN_LIMITS: Record<Plan, { setups: number; chats: number; strategies: number; openTrades: number }> = {
  Free: { setups: 40, chats: 40, strategies: 3, openTrades: 5 },
  Pro: { setups: Infinity, chats: 300, strategies: 50, openTrades: 50 },
  Elite: { setups: Infinity, chats: Infinity, strategies: Infinity, openTrades: Infinity },
};
export const START_BALANCE = 10_000;
const DEFAULT_SETTINGS: Settings = { defaultTf: "4h", riskPct: 1, leverage: 3, geminiKey: "", intro: true, exchange: "binance", telegram: DEFAULT_TG, alerts: [], deployed: [], journal: {}, auto: DEFAULT_AUTO, push: [], risk: DEFAULT_RISK };
const today = () => new Date().toISOString().slice(0, 10);

interface State {
  user: User | null;
  watchlist: string[];
  trades: Trade[];
  strategies: SavedStrategy[];
  setups: Setup[];
  balance: number;
  settings: Settings;
  usage: Usage;
}
const EMPTY: State = { user: null, watchlist: ["BTC", "ETH", "SOL", "BNB", "XRP"], trades: [], strategies: [], setups: [], balance: START_BALANCE, settings: DEFAULT_SETTINGS, usage: { day: today(), setups: 0, chats: 0 } };

interface Ctx extends State {
  ready: boolean;
  mode: "cloud" | "local";
  sync: SyncStatus;
  syncError: string | null;
  limits: (typeof PLAN_LIMITS)[Plan];
  signIn: (r: { email: string; name: string; cloud: boolean }) => Promise<boolean>;
  hydrateCloud: () => Promise<boolean>;
  signOut: () => Promise<void>;
  toggleWatch: (s: string) => void;
  openTrade: (t: Omit<Trade, "id" | "status" | "openedAt">) => { ok: boolean; error?: string };
  closeTrade: (id: string, price: number, reason: string, at?: number) => void;
  bookTp1: (id: string, price: number) => void;
  markChecked: (id: string, at: number) => void;
  deleteTrade: (id: string) => void;
  resetPaper: () => void;
  saveStrategy: (s: Omit<SavedStrategy, "id" | "createdAt">) => { ok: boolean; error?: string };
  deleteStrategy: (id: string) => void;
  logSetup: (symbol: string, tf: string, v: Verdict) => Setup | null;
  updateSetups: (patch: { id: string; status: Setup["status"] }[]) => void;
  deleteSetup: (id: string) => void;
  setPlan: (p: Plan) => void;
  updateProfile: (p: { name?: string }) => void;
  /** re-read settings written by the server (Telegram link, fired alerts) */
  refreshSettings: () => Promise<void>;
  updateSettings: (p: Partial<Settings>) => void;
  consume: (k: "setups" | "chats") => boolean;
  remaining: (k: "setups" | "chats") => number;
}
const AppCtx = createContext<Ctx | null>(null);

/* ------------------------------ local storage ------------------------------ */
const SESSION = "coinlens:session";
const wsKey = (email: string) => `coinlens:ws:${email}`;
const GEMINI = "coinlens:gemini";
const readGemini = () => { try { return localStorage.getItem(GEMINI) || ""; } catch { return ""; } };
function loadLocal(): State {
  try {
    const email = localStorage.getItem(SESSION);
    if (!email) return { ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() } };
    const s = JSON.parse(localStorage.getItem(wsKey(email)) || "null");
    if (!s?.user) return { ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() } };
    return { ...EMPTY, ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings, telegram: { ...DEFAULT_TG, ...(s.settings?.telegram || {}) }, auto: { ...DEFAULT_AUTO, ...(s.settings?.auto || {}) }, risk: { ...DEFAULT_RISK, ...(s.settings?.risk || {}) }, geminiKey: readGemini() } };
  } catch {
    return EMPTY;
  }
}

/* ------------------------------ row mappers ------------------------------ */
const toTradeRow = (t: Trade) => ({
  id: t.id, symbol: t.symbol, side: t.side, tf: t.tf ?? null, entry: t.entry, stop: t.stop ?? null, tp1: t.tp1 ?? null, tp2: t.tp2 ?? null, tp3: t.tp3 ?? null,
  qty: t.qty, leverage: t.leverage, margin: t.margin, status: t.status, exit_price: t.exit ?? null, pnl: t.pnl ?? null, reason: t.reason ?? null,
  source: t.source, confidence: t.confidence ?? null, note: t.note ?? null, opened_at: new Date(t.openedAt).toISOString(), closed_at: t.closedAt ? new Date(t.closedAt).toISOString() : null,
  tp1_hit: !!t.tp1Hit, booked: t.booked ?? 0, checked_at: t.checkedAt ? new Date(t.checkedAt).toISOString() : null,
});
const n = (x: any) => (x === null || x === undefined ? null : Number(x));
const fromTradeRow = (r: any): Trade => ({
  id: r.id, symbol: r.symbol, side: r.side, tf: r.tf ?? undefined, entry: +r.entry, stop: n(r.stop), tp1: n(r.tp1), tp2: n(r.tp2), tp3: n(r.tp3),
  qty: +r.qty, leverage: +r.leverage, margin: +r.margin, status: r.status, exit: n(r.exit_price), pnl: n(r.pnl), reason: r.reason, source: r.source || "manual",
  confidence: n(r.confidence), note: r.note, openedAt: new Date(r.opened_at).getTime(), closedAt: r.closed_at ? new Date(r.closed_at).getTime() : null,
  tp1Hit: !!r.tp1_hit, booked: n(r.booked) ?? 0, checkedAt: r.checked_at ? new Date(r.checked_at).getTime() : null,
});
const toSetupRow = (s: Setup) => ({
  id: s.id, symbol: s.symbol, tf: s.tf, action: s.action, confidence: s.confidence, score: s.score, entry: s.entry, stop: s.stop, tp1: s.tp1, tp2: s.tp2, tp3: s.tp3,
  reasons: s.reasons, status: s.status, created_at: new Date(s.createdAt).toISOString(), resolved_at: s.resolvedAt ? new Date(s.resolvedAt).toISOString() : null,
});
const fromSetupRow = (r: any): Setup => ({
  id: r.id, symbol: r.symbol, tf: r.tf, action: r.action, confidence: +r.confidence, score: +r.score, entry: +r.entry, stop: +r.stop, tp1: +r.tp1, tp2: +r.tp2, tp3: +r.tp3,
  reasons: r.reasons || [], status: r.status, createdAt: new Date(r.created_at).getTime(), resolvedAt: r.resolved_at ? new Date(r.resolved_at).getTime() : null,
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"cloud" | "local">("local");
  const [sync, setSync] = useState<SyncStatus>("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const hydratedFor = useRef<string | null>(null);
  const hydrating = useRef<Promise<boolean> | null>(null);
  const pending = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  /* ------------------------------ cloud writes ------------------------------ */
  const track = useCallback((fn: () => PromiseLike<{ error: any }>) => {
    if (modeRef.current !== "cloud" || !supabase) return;
    pending.current++;
    setSync("saving");
    Promise.resolve(fn())
      .then(({ error }) => {
        if (error) throw new Error(error.message);
        setSyncError(null);
        if (--pending.current === 0) setSync("saved");
      })
      .catch((e: any) => {
        pending.current = Math.max(0, pending.current - 1);
        setSync("error");
        setSyncError(e?.message || "Could not save to the cloud");
        console.error("[CoinLens sync]", e);
      });
  }, []);
  const settingsChain = useRef<Promise<void>>(Promise.resolve());
  const refreshSettings = useCallback(async () => {
    const uid = stateRef.current.user?.id;
    if (!supabase || modeRef.current !== "cloud" || !uid) return;
    const { data } = await supabase.from("profiles").select("settings").eq("id", uid).single();
    const db = (data?.settings || {}) as any;
    setState((s) => ({ ...s, settings: { ...s.settings, telegram: { ...s.settings.telegram, ...(db.telegram || {}) }, alerts: db.alerts ?? s.settings.alerts, push: db.push ?? s.settings.push } }));
  }, []);
  const saveProfile = useCallback(
    (patch: Record<string, any>) => {
      const uid = stateRef.current.user?.id;
      if (!uid) return;
      track(() => supabase!.from("profiles").update(patch).eq("id", uid));
    },
    [track]
  );

  const hydrate = useCallback(async (): Promise<boolean> => {
    if (!supabase) return false;
    const { data } = await supabase.auth.getSession();
    const au = data.session?.user;
    if (!au) return false;
    if (hydratedFor.current === au.id) return true;
    if (hydrating.current) return hydrating.current;
    const run = (async () => {
      try {
        const sb = supabase!;
        let { data: p, error } = await sb.from("profiles").select("*").eq("id", au.id).maybeSingle();
        if (error) throw error;
        const meta = au.user_metadata || {};
        if (!p) {
          const row = { id: au.id, name: meta.full_name || meta.name || (au.email || "").split("@")[0], email: au.email };
          const ins = await sb.from("profiles").upsert(row).select("*").single();
          if (ins.error) throw ins.error;
          p = ins.data;
        }
        const [tr, st, su] = await Promise.all([
          sb.from("trades").select("*").order("opened_at", { ascending: false }).limit(500),
          sb.from("strategies").select("*").order("created_at", { ascending: false }),
          sb.from("setups").select("*").order("created_at", { ascending: false }).limit(300),
        ]);
        if (tr.error) throw tr.error;
        if (st.error) throw st.error;
        if (su.error) throw su.error;
        const usage = p.usage?.day === today() ? { setups: 0, chats: 0, ...p.usage } : { day: today(), setups: 0, chats: 0 };
        hydratedFor.current = au.id;
        setState({
          user: { id: au.id, name: p.name || meta.full_name || meta.name || (au.email || "").split("@")[0], email: au.email || p.email || "", plan: p.plan || "Free", joined: new Date(p.created_at || au.created_at).getTime(), avatar: (meta.avatar_url || meta.picture || undefined) as string | undefined },
          watchlist: p.watchlist?.length ? p.watchlist : EMPTY.watchlist,
          trades: (tr.data || []).map(fromTradeRow),
          strategies: (st.data || []).map((r: any) => ({ id: r.id, name: r.name, rules: r.rules, symbol: r.symbol, tf: r.tf, stats: r.stats || {}, createdAt: new Date(r.created_at).getTime() })),
          setups: (su.data || []).map(fromSetupRow),
          balance: p.paper_balance !== null && p.paper_balance !== undefined ? +p.paper_balance : START_BALANCE,
          settings: { ...DEFAULT_SETTINGS, ...(p.settings || {}), telegram: { ...DEFAULT_TG, ...(p.settings?.telegram || {}) }, auto: { ...DEFAULT_AUTO, ...(p.settings?.auto || {}) }, risk: { ...DEFAULT_RISK, ...(p.settings?.risk || {}) }, geminiKey: readGemini() },
          usage,
        });
        setMode("cloud");
        setSync("saved");
        setSyncError(null);
        return true;
      } catch (e: any) {
        console.error("[CoinLens] could not load account", e);
        setSync("error");
        const msg = String(e?.message || "");
        setSyncError(/relation|does not exist|schema cache/i.test(msg) ? "Database tables are missing — run supabase/schema.sql in the Supabase SQL editor." : msg || "Could not load your account");
        return false;
      } finally {
        hydrating.current = null;
      }
    })();
    hydrating.current = run;
    return run;
  }, []);

  /* network hiccups (blocked feeds, aborted fetches, closed sockets) are handled by fallbacks — never surface them as app errors */
  useEffect(() => {
    const quiet = (e: PromiseRejectionEvent) => {
      const m = String(e.reason?.name || "") + " " + String(e.reason?.message || e.reason || "");
      if (/AbortError|Failed to fetch|NetworkError|Load failed|network|timeout|WebSocket|ERR_|^\s*\d{3}\s*$/i.test(m)) e.preventDefault();
    };
    window.addEventListener("unhandledrejection", quiet);
    return () => window.removeEventListener("unhandledrejection", quiet);
  }, []);

  /* --------------------------------- boot ---------------------------------- */
  useEffect(() => {
    let unsub: (() => void) | undefined;
    (async () => {
      if (supabase) {
        const ok = await hydrate();
        if (!ok) setState(loadLocal());
        const { data } = supabase.auth.onAuthStateChange((event, session) => {
          if (event === "SIGNED_IN" && session?.user && hydratedFor.current !== session.user.id) setTimeout(() => hydrate(), 0);
          if (event === "SIGNED_OUT" && hydratedFor.current) {
            hydratedFor.current = null;
            setMode("local");
            setState({ ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() } });
          }
        });
        unsub = () => data.subscription.unsubscribe();
      } else setState(process.env.NEXT_PUBLIC_ALLOW_DEMO === "1" || process.env.NODE_ENV !== "production" ? loadLocal() : { ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() } }); // a published site never opens on a browser-only demo session
      setReady(true);
    })();
    return () => unsub?.();
  }, [hydrate]);

  // demo-mode persistence
  useEffect(() => {
    if (!ready || mode !== "local" || !state.user) return;
    try {
      localStorage.setItem(wsKey(state.user.email), JSON.stringify({ ...state, settings: { ...state.settings, geminiKey: "" } }));
    } catch {}
  }, [state, ready, mode]);

  /* -------------------------------- actions -------------------------------- */
  const signIn = useCallback(
    async (r: { email: string; name: string; cloud: boolean }) => {
      if (r.cloud) return hydrate();
      try {
        localStorage.setItem(SESSION, r.email);
      } catch {}
      const s = loadLocal();
      setState(s.user ? s : { ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() }, user: { id: "local_" + r.email, name: r.name, email: r.email, plan: "Free", joined: Date.now() } });
      setMode("local");
      return true;
    },
    [hydrate]
  );

  const signOut = useCallback(async () => {
    if (supabase && modeRef.current === "cloud") await supabase.auth.signOut();
    try {
      localStorage.removeItem(SESSION);
    } catch {}
    hydratedFor.current = null;
    setMode("local");
    setState({ ...EMPTY, settings: { ...DEFAULT_SETTINGS, geminiKey: readGemini() } });
  }, []);

  const limits = PLAN_LIMITS[state.user?.plan ?? "Free"];

  const toggleWatch = useCallback(
    (s: string) => {
      const cur = stateRef.current.watchlist;
      const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s];
      setState((st) => ({ ...st, watchlist: next }));
      saveProfile({ watchlist: next });
    },
    [saveProfile]
  );

  const openTrade: Ctx["openTrade"] = useCallback(
    (t) => {
      const st = stateRef.current;
      const lim = PLAN_LIMITS[st.user?.plan ?? "Free"];
      const open = st.trades.filter((x) => x.status === "open").length;
      if (open >= lim.openTrades) return { ok: false, error: `${st.user?.plan ?? "Free"} plan allows ${lim.openTrades} open paper trades. Close one or upgrade.` };
      if (t.margin > st.balance + 1e-9) return { ok: false, error: `Not enough paper balance (available ${st.balance.toFixed(2)} USDT).` };
      if (!(t.qty > 0) || !(t.entry > 0)) return { ok: false, error: "Invalid size or entry." };
      const trade: Trade = { ...t, id: newId(), status: "open", openedAt: Date.now() };
      const balance = st.balance - t.margin;
      setState((s) => ({ ...s, trades: [trade, ...s.trades], balance }));
      track(() => supabase!.from("trades").insert(toTradeRow(trade)));
      saveProfile({ paper_balance: balance });
      return { ok: true };
    },
    [track, saveProfile]
  );

  const closeTrade = useCallback(
    (id: string, price: number, reason: string, at?: number) => {
      const st = stateRef.current;
      const t = st.trades.find((x) => x.id === id);
      if (!t || t.status !== "open") return;
      const dir = t.side === "LONG" ? 1 : -1;
      const rest = Math.max(-t.margin, dir * (price - t.entry) * t.qty);
      const pnl = rest + (t.booked ?? 0);
      const when = at ?? Date.now();
      const closed: Trade = { ...t, status: "closed", exit: price, pnl, reason, closedAt: when };
      const balance = st.balance + t.margin + rest;
      stateRef.current = { ...st, trades: st.trades.map((x) => (x.id === id ? closed : x)), balance };
      setState((s) => ({ ...s, trades: s.trades.map((x) => (x.id === id ? closed : x)), balance }));
      track(() => supabase!.from("trades").update({ status: "closed", exit_price: price, pnl, reason, closed_at: new Date(when).toISOString() }).eq("id", id));
      saveProfile({ paper_balance: balance });
    },
    [track, saveProfile]
  );

  /** TP1 reached: bank 50% at TP1 and move the stop to entry — exactly the engine's plan */
  const bookTp1 = useCallback(
    (id: string, price: number) => {
      const st = stateRef.current;
      const t = st.trades.find((x) => x.id === id);
      if (!t || t.status !== "open" || t.tp1Hit) return;
      const dir = t.side === "LONG" ? 1 : -1;
      const half = t.qty / 2, pnl = dir * (price - t.entry) * half;
      const upd: Trade = { ...t, qty: t.qty - half, margin: t.margin / 2, booked: (t.booked ?? 0) + pnl, tp1Hit: true, stop: t.entry };
      const balance = st.balance + t.margin / 2 + pnl;
      stateRef.current = { ...st, trades: st.trades.map((x) => (x.id === id ? upd : x)), balance };
      setState((s) => ({ ...s, trades: s.trades.map((x) => (x.id === id ? upd : x)), balance }));
      track(() => supabase!.from("trades").update({ qty: upd.qty, margin: upd.margin, booked: upd.booked, tp1_hit: true, stop: upd.stop }).eq("id", id));
      saveProfile({ paper_balance: balance });
    },
    [track, saveProfile]
  );

  /** remember the last candle that was checked for this trade (so reopening the app replays only what's new) */
  const markChecked = useCallback(
    (id: string, at: number) => {
      const st = stateRef.current;
      const t = st.trades.find((x) => x.id === id);
      if (!t || t.status !== "open") return;
      const upd = { ...t, checkedAt: at };
      stateRef.current = { ...st, trades: st.trades.map((x) => (x.id === id ? upd : x)) };
      setState((s) => ({ ...s, trades: s.trades.map((x) => (x.id === id ? upd : x)) }));
      track(() => supabase!.from("trades").update({ checked_at: new Date(at).toISOString() }).eq("id", id));
    },
    [track]
  );

  const deleteTrade = useCallback(
    (id: string) => {
      const t = stateRef.current.trades.find((x) => x.id === id);
      if (!t) return;
      const refund = t.status === "open" ? t.margin : 0;
      const balance = stateRef.current.balance + refund;
      setState((s) => ({ ...s, trades: s.trades.filter((x) => x.id !== id), balance }));
      track(() => supabase!.from("trades").delete().eq("id", id));
      if (refund) saveProfile({ paper_balance: balance });
    },
    [track, saveProfile]
  );

  const resetPaper = useCallback(() => {
    const uid = stateRef.current.user?.id;
    setState((s) => ({ ...s, trades: [], balance: START_BALANCE }));
    if (uid) track(() => supabase!.from("trades").delete().eq("user_id", uid));
    saveProfile({ paper_balance: START_BALANCE });
  }, [track, saveProfile]);

  const saveStrategy: Ctx["saveStrategy"] = useCallback(
    (s) => {
      const st = stateRef.current;
      const lim = PLAN_LIMITS[st.user?.plan ?? "Free"];
      if (st.strategies.length >= lim.strategies) return { ok: false, error: `${st.user?.plan ?? "Free"} plan can save ${lim.strategies} strategies. Delete one or upgrade.` };
      const row: SavedStrategy = { ...s, id: newId(), createdAt: Date.now() };
      setState((x) => ({ ...x, strategies: [row, ...x.strategies] }));
      track(() => supabase!.from("strategies").insert({ id: row.id, name: row.name, rules: row.rules, symbol: row.symbol, tf: row.tf, stats: row.stats }));
      return { ok: true };
    },
    [track]
  );
  const deleteStrategy = useCallback(
    (id: string) => {
      setState((x) => ({ ...x, strategies: x.strategies.filter((s) => s.id !== id) }));
      track(() => supabase!.from("strategies").delete().eq("id", id));
    },
    [track]
  );

  const logSetup = useCallback(
    (symbol: string, tf: string, v: Verdict) => {
      if (!v.levels || v.action === "WAIT") return null;
      // one open setup per coin+timeframe+direction
      const dupe = stateRef.current.setups.find((s) => s.symbol === symbol && s.tf === tf && s.action === v.action && s.status === "open");
      if (dupe) return dupe;
      const s: Setup = {
        id: newId(), symbol, tf, action: v.action, confidence: v.confidence, score: +v.score.toFixed(3),
        entry: v.levels.entry, stop: v.levels.stop, tp1: v.levels.tp1, tp2: v.levels.tp2, tp3: v.levels.tp3, reasons: v.reasons.slice(0, 4), status: "open", createdAt: Date.now(),
      };
      setState((x) => ({ ...x, setups: [s, ...x.setups].slice(0, 300) }));
      track(() => supabase!.from("setups").insert(toSetupRow(s)));
      return s;
    },
    [track]
  );
  const updateSetups = useCallback(
    (patch: { id: string; status: Setup["status"] }[]) => {
      if (!patch.length) return;
      const now = Date.now();
      setState((x) => ({ ...x, setups: x.setups.map((s) => { const p = patch.find((q) => q.id === s.id); return p ? { ...s, status: p.status, resolvedAt: p.status === "open" ? null : now } : s; }) }));
      patch.forEach((p) => track(() => supabase!.from("setups").update({ status: p.status, resolved_at: p.status === "open" ? null : new Date(now).toISOString() }).eq("id", p.id)));
    },
    [track]
  );
  const deleteSetup = useCallback(
    (id: string) => {
      setState((x) => ({ ...x, setups: x.setups.filter((s) => s.id !== id) }));
      track(() => supabase!.from("setups").delete().eq("id", id));
    },
    [track]
  );

  const setPlan = useCallback(
    (plan: Plan) => {
      setState((s) => (s.user ? { ...s, user: { ...s.user, plan } } : s));
      saveProfile({ plan });
    },
    [saveProfile]
  );
  const updateProfile = useCallback(
    (p: { name?: string }) => {
      setState((s) => (s.user ? { ...s, user: { ...s.user, ...p } } : s));
      saveProfile(p);
      if (supabase && modeRef.current === "cloud" && p.name) supabase.auth.updateUser({ data: { full_name: p.name } });
    },
    [saveProfile]
  );
  const updateSettings = useCallback(
    (p: Partial<Settings>) => {
      if (p.geminiKey !== undefined) {
        try {
          localStorage.setItem(GEMINI, p.geminiKey);
        } catch {}
      }
      const next = { ...stateRef.current.settings, ...p };
      setState((s) => ({ ...s, settings: next }));
      const { geminiKey, ...rest } = next;
      void geminiKey;
      const uid = stateRef.current.user?.id;
      if (supabase && modeRef.current === "cloud" && uid) {
        // merge with the server copy: the 24/7 scanner and the Telegram bot also write to settings
        const prev = settingsChain.current;
        const job = (async () => {
          await prev.catch(() => {});
          const { data } = await supabase!.from("profiles").select("settings").eq("id", uid).single();
          const db = (data?.settings || {}) as any;
          const patch: any = { ...p };
          delete patch.geminiKey;
          if (patch.telegram && db.telegram?.linked && patch.telegram.linked !== false && !patch.telegram.chatId) patch.telegram = { ...patch.telegram, chatId: db.telegram.chatId, linked: true };
          if (patch.alerts && Array.isArray(db.alerts)) patch.alerts = patch.alerts.map((a: any) => (db.alerts.find((x: any) => x.id === a.id && x.fired) ? { ...a, fired: a.fired || db.alerts.find((x: any) => x.id === a.id).fired } : a));
          return supabase!.from("profiles").update({ settings: { ...db, ...patch } }).eq("id", uid);
        })();
        settingsChain.current = job.then(() => undefined);
        track(() => job);
      } else saveProfile({ settings: rest });
    },
    [saveProfile]
  );

  const remaining = useCallback((k: "setups" | "chats") => {
    const st = stateRef.current;
    const lim = PLAN_LIMITS[st.user?.plan ?? "Free"][k];
    const used = st.usage.day === today() ? st.usage[k] : 0;
    return Math.max(0, lim - used);
  }, []);
  const consume = useCallback(
    (k: "setups" | "chats") => {
      if (remaining(k) <= 0) return false;
      const st = stateRef.current;
      const base = st.usage.day === today() ? st.usage : { day: today(), setups: 0, chats: 0 };
      const usage = { ...base, [k]: base[k] + 1 };
      stateRef.current = { ...st, usage };
      setState((s) => ({ ...s, usage }));
      saveProfile({ usage });
      return true;
    },
    [remaining, saveProfile]
  );

  // keep the market-data source in sync before any page fetches (render-time, idempotent)
  if (typeof window !== "undefined" && getExchange() !== (state.settings.exchange || "binance")) setExchange(state.settings.exchange || "binance");

  const value = useMemo<Ctx>(
    () => ({
      ...state, ready, mode, sync, syncError, limits,
      signIn, hydrateCloud: hydrate, signOut, toggleWatch, openTrade, closeTrade, bookTp1, markChecked, deleteTrade, resetPaper,
      saveStrategy, deleteStrategy, logSetup, updateSetups, deleteSetup, setPlan, updateProfile, updateSettings, refreshSettings, consume, remaining,
    }),
    [state, ready, mode, sync, syncError, limits, signIn, hydrate, signOut, toggleWatch, openTrade, closeTrade, bookTp1, markChecked, deleteTrade, resetPaper, saveStrategy, deleteStrategy, logSetup, updateSetups, deleteSetup, setPlan, updateProfile, updateSettings, refreshSettings, consume, remaining]
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be inside <AppProvider>");
  return c;
}
