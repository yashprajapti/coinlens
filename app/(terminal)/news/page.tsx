"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Clock, Coffee, ExternalLink, Globe2, Loader2, MapPin, Rss, TrendingDown, TrendingUp, X } from "lucide-react";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { NewsVerdictCard } from "@/components/terminal/NewsVerdictCard";
import { buildNewsVerdict, type NewsVerdict } from "@/lib/newsverdict";
import { impactOf } from "@/lib/newsimpact";
import { toast } from "@/components/ui/Toast";
import { COINS } from "@/lib/coins";
import { useNews, useTickers } from "@/lib/hooks";
import { countryShort, predictFor, type NewsItem, type NewsKind } from "@/lib/news";
import { countryHeat, sentColor } from "@/components/terminal/NewsGlobe";
import { hms, relDays, sessionState, upcomingEvents } from "@/lib/sessions";
import { useApp } from "@/lib/store";
import { cn, timeAgo } from "@/lib/utils";

const NewsGlobe = dynamic(() => import("@/components/terminal/NewsGlobe").then((m) => m.NewsGlobe), { ssr: false, loading: () => <div className="h-full" /> });

const SRC_COLOR: Record<string, string> = { CoinDesk: "#3B82F6", Cointelegraph: "#F5B84A", Decrypt: "#22D3EE", "The Block": "#E5E7EB", CryptoSlate: "#60A5FA", "Bitcoin Magazine": "#F97316", "The Defiant": "#A78BFA", "BBC World": "#F87171", "Al Jazeera": "#FBBF24", "The Guardian": "#38BDF8", "NYT World": "#E5E7EB", "CNBC Economy": "#34D399", "CNBC Markets": "#34D399", MarketWatch: "#4ADE80", "Investing.com": "#FB923C" };
const Label = ({ s }: { s: number }) => (s > 0.12 ? <span className="flex items-center gap-1 font-semibold text-[#22E68C]"><TrendingUp size={12} />BULLISH</span> : s < -0.12 ? <span className="flex items-center gap-1 font-semibold text-[#FF4060]"><TrendingDown size={12} />BEARISH</span> : <span className="font-semibold text-[#FAC43C]">— NEUTRAL</span>);

function TodaysRead({ items }: { items: NewsItem[] }) {
  const { consume, remaining } = useApp();
  const tickers = useTickers();
  const [v, setV] = useState<NewsVerdict | null>(null);
  const [busy, setBusy] = useState(false);
  const gen = () => {
    if (!consume("setups")) return toast("Out of credits for today", undefined, "error");
    setBusy(true);
    const vols = Object.fromEntries(Object.values(tickers).map((t) => [t.symbol, Math.max(1.5, ((t.high24h - t.low24h) / (t.price || 1)) * 100)]));
    setTimeout(() => { setV(buildNewsVerdict(items, vols, tickers.BTC ? { change24h: tickers.BTC.change24h } : undefined)); setBusy(false); }, 450);
  };
  if (v)
    return (
      <div>
        <NewsVerdictCard v={v} />
        <button onClick={gen} disabled={busy} className="mt-2 w-full text-center text-[11.5px] text-mute hover:text-white">{busy ? "Updating…" : "↻ Refresh verdict · 1 credit"}</button>
      </div>
    );
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-white"><Coffee size={15} className="text-mint" /> News verdict</div>
      <p className="mt-1.5 text-[12.5px] text-mute">Bullish / bearish call on the whole news flow — drivers, coins most affected, risks and a playbook.</p>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={gen} disabled={busy || !items.length} className="rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-void-950 transition hover:bg-white/90 disabled:opacity-60">{busy ? <Loader2 size={14} className="animate-spin" /> : "Generate"}</button>
        <span className="text-[11.5px] text-mute">1 credit · {Number.isFinite(remaining("setups")) ? `${remaining("setups")} left` : "unlimited"}</span>
      </div>
    </div>
  );
}

const MAINSTREAM = /bloomberg|reuters|cnbc|bbc|guardian|nyt|al jazeera|marketwatch|wsj|financial times|investing/i;
const km = (a: NewsItem, b: NewsItem) => { const R = 6371, t = Math.PI / 180, dLa = (b.geo.lat - a.geo.lat) * t, dLo = (b.geo.lng - a.geo.lng) * t; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.geo.lat * t) * Math.cos(b.geo.lat * t) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

/** deeepr-style detail card for the selected story: what it is, where, how much it matters for crypto, and why */
function StoryPanel({ n, all, onClose, onPick }: { n: NewsItem; all: NewsItem[]; onClose: () => void; onPick: (id: string) => void }) {
  const im = impactOf(n.title, n.sentiment);
  const near = all.filter((x) => x.id !== n.id && x.geo.exact && (x.geo.country === n.geo.country || km(n, x) < 1500)).sort((a, b) => km(n, a) - km(n, b) || b.published - a.published).slice(0, 4);
  const col = n.sentiment > 0.12 ? "#22E68C" : n.sentiment < -0.12 ? "#FF4060" : "#FAC43C";
  const rel = Math.round(n.impact * 100);
  return (
    <motion.div initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 30, opacity: 0 }} className="rounded-2xl border border-white/[0.1] bg-void-900/92 p-4 backdrop-blur-xl">
      <div className="flex items-center gap-2 text-[11px] text-mute">
        <Rss size={11} className="text-[#5EC8FF]" /> <span className="text-white/80">{n.source}</span>
        {MAINSTREAM.test(n.source) && <span className="rounded border border-white/15 px-1.5 py-px font-mono text-[9.5px] tracking-wider text-white/70">MAINSTREAM</span>}
        <span>· {timeAgo(n.published)}</span>
        <button onClick={onClose} className="ml-auto text-mute hover:text-white" aria-label="Close story"><X size={14} /></button>
      </div>
      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-white">{n.title}</h3>
      {n.summary && <p className="mt-2 line-clamp-5 text-[12.5px] leading-relaxed text-mute">{n.summary}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ring-1" style={{ color: col, background: col + "14", borderColor: col }}>{n.sentiment > 0.12 ? <TrendingUp size={11} /> : n.sentiment < -0.12 ? <TrendingDown size={11} /> : "—"} {n.sentiment > 0.12 ? "BULLISH" : n.sentiment < -0.12 ? "BEARISH" : "NEUTRAL"}</span>
        <span className="flex items-center gap-1 rounded-md bg-white/[0.05] px-2 py-0.5 text-white/80"><MapPin size={10} />{n.geo.label}</span>
        <span className="rounded-md bg-[#5EC8FF]/10 px-2 py-0.5 font-mono uppercase text-[#5EC8FF]">{n.kind}</span>
        {n.coins.slice(0, 4).map((c) => <Link key={c} href={`/coin/${c}`} className="rounded-md bg-white/[0.05] px-2 py-0.5 text-white/80 hover:text-mint">{c}</Link>)}
      </div>
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-white/[0.035] px-3 py-2.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-mute">Crypto rel.</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-[#FAC43C] to-[#F59E0B]" style={{ width: `${rel}%` }} /></div>
        <span className="font-mono text-[12px] text-[#FAC43C]">{rel}</span>
      </div>
      <div className="mt-3 rounded-xl bg-white/[0.035] p-3 text-[12.5px] leading-snug">
        <div className="font-mono text-[10px] uppercase tracking-wider text-mute">What it does to price</div>
        <div className="mt-1 text-white/90"><span className="mr-1">{im.icon}</span><b className="font-semibold">{im.cat}</b> → <span style={{ color: im.dir === 1 ? "#22E68C" : im.dir === -1 ? "#FF4060" : "#FAC43C" }}>{im.dir === 1 ? "bullish" : im.dir === -1 ? "bearish" : "unclear"}</span></div>
        <div className="mt-1 text-mute">{im.why}</div>
      </div>
      {near.length > 0 && (
        <div className="mt-3">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Nearby events</div>
          <div className="mt-1.5 space-y-1.5">
            {near.map((x) => (
              <button key={x.id} onClick={() => onPick(x.id)} className="flex w-full items-start gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-left hover:bg-white/[0.06]">
                <i className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: x.sentiment > 0.12 ? "#22E68C" : x.sentiment < -0.12 ? "#FF4060" : "#FAC43C" }} />
                <span className="min-w-0"><span className="line-clamp-1 text-[12.5px] text-white/90">{x.title}</span><span className="font-mono text-[10.5px] text-mute">{x.source} · {timeAgo(x.published)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
      {n.link.startsWith("http") && <a href={n.link} target="_blank" rel="noreferrer" className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#5EC8FF]/30 bg-[#5EC8FF]/[0.07] text-[12.5px] font-medium text-[#5EC8FF] hover:bg-[#5EC8FF]/15"><ExternalLink size={12} /> Read source</a>}
    </motion.div>
  );
}

function Sessions() {
  const [t, setT] = useState(Date.now());
  useEffect(() => { const iv = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(iv); }, []);
  const st = sessionState(t);
  const ist = new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-void-900/85 p-4 backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5EC8FF]"><Clock size={13} /> Trading sessions</span>
        <span className="font-mono text-[11px] text-mute">{ist} IST</span>
      </div>
      <div className="mt-3 grid grid-cols-[52px_1fr] gap-y-2 text-[13px]">
        <span className="font-mono text-[10.5px] uppercase text-mute">Now</span>
        <span className="text-white/85">{st.now.length ? st.now.map((x) => <span key={x.s.id} className="mr-3 inline-flex items-center gap-1.5"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22E68C]" /><b className="font-semibold text-white">{x.s.name}</b> · {x.s.city} <span className="font-mono text-[11px] text-mute">closes {hms(x.closesAt - t)}</span></span>) : <span className="text-mute">No session open</span>}</span>
        <span className="font-mono text-[10.5px] uppercase text-mute">Next</span>
        <span className="flex items-center justify-between text-white/85"><span><b className="font-semibold text-white">{st.next.s.name}</b> · {st.next.s.city}</span><span className="font-mono text-[12px] text-white"><span className="mr-1 text-[10px] text-mute">opens in</span>{hms(st.next.opensAt - t)}</span></span>
      </div>
    </div>
  );
}

function Events() {
  const [open, setOpen] = useState(true);
  const ev = useMemo(() => upcomingEvents(new Date(), 5), []);
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-void-900/85 p-4 backdrop-blur-xl">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between">
        <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5EC8FF]"><CalendarDays size={13} /> Upcoming events</span>
        <ChevronDown size={15} className={cn("text-mute transition", !open && "-rotate-90")} />
      </button>
      {open && (
        <div className="mt-2 space-y-2.5">
          {ev.map((e) => (
            <div key={e.name + +e.date}>
              <div className="flex items-center justify-between font-mono text-[10.5px]"><span className="flex items-center gap-1.5 text-mute"><i className={cn("h-1.5 w-1.5 rounded-full", e.kind === "FOMC" ? "bg-[#FF4060]" : e.kind === "CPI" ? "bg-[#FF4060]" : "bg-[#FAC43C]")} />{e.date.toUTCString().slice(8, 11)} {e.date.getUTCDate()}{e.est ? " · est." : ""}</span><span className="text-[#FAC43C]">{relDays(e.date)}</span></div>
              <div className="text-[13px] text-white/90">{e.name}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function EarthRadar() {
  const news = useNews();
  const tickers = useTickers();
  const [kind, setKind] = useState<"all" | NewsKind>("all");
  const [country, setCountry] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [more, setMore] = useState(false);
  const [story, setStory] = useState<string | null>(null);
  const pick = (id: string) => { const n = (news?.items ?? []).find((x) => x.id === id); if (!n) return; setStory(id); setOpen(id); if (n.geo.exact) setFocus({ lat: n.geo.lat, lng: n.geo.lng }); };
  const items = useMemo(() => news?.items ?? [], [news]);
  const heat = useMemo(() => countryHeat(items), [items]);
  const countries = useMemo(() => Object.values(heat).sort((a, b) => b.n - a.n), [heat]);
  const feed = useMemo(() => items.filter((n) => (kind === "all" || n.kind === kind) && (!country || n.geo.country === country)), [items, kind, country]);
  const globeItems = useMemo(() => items.filter((n) => kind === "all" || n.kind === kind), [items, kind]);
  const market = useMemo(() => predictFor("MARKET", items), [items]);
  const preds = useMemo(() => COINS.map((c) => { const t = tickers[c.symbol]; return predictFor(c.symbol, items, t ? Math.max(1.5, ((t.high24h - t.low24h) / t.price) * 100) : 3); }).filter((p) => p.count > 0).sort((a, b) => Math.abs(b.score) * Math.sqrt(b.count) - Math.abs(a.score) * Math.sqrt(a.count)).slice(0, 8), [items, tickers]);

  return (
    <div className="relative -mx-4 -my-6 h-[calc(100vh-3.5rem)] overflow-hidden sm:-mx-6 lg:-mx-8">
      {/* space backdrop */}
      <div className="absolute inset-0 bg-[#03060D]" />
      <div className="bg-grid absolute inset-0 opacity-40" />
      <div className="absolute inset-0 opacity-70" style={{ backgroundImage: "radial-gradient(1px 1px at 12% 18%, #fff8, transparent), radial-gradient(1px 1px at 72% 12%, #fff6, transparent), radial-gradient(1px 1px at 88% 64%, #fff7, transparent), radial-gradient(1px 1px at 34% 82%, #fff5, transparent), radial-gradient(1.5px 1.5px at 58% 46%, #fff4, transparent), radial-gradient(1px 1px at 22% 58%, #fff6, transparent), radial-gradient(1px 1px at 92% 30%, #fff5, transparent)" }} />

      {/* globe */}
      <div className="absolute inset-0 lg:left-[400px] lg:right-[360px]">
        <NewsGlobe items={globeItems} country={country} onCountry={(c) => { setCountry(c); setOpen(null); }} focus={focus} onStory={pick} selected={items.find((x) => x.id === story) ?? null} />
      </div>

      {/* live feed */}
      <aside className="absolute bottom-3 left-3 top-3 z-10 flex w-[min(380px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-void-900/90 backdrop-blur-xl">
        <div className="border-b border-white/[0.06] p-4 pb-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[15px] font-semibold tracking-wide text-white"><Rss size={16} className="text-[#5EC8FF]" /> LIVE FEED</span>
            <span className="flex items-center gap-1.5 text-xs text-mute"><i className="h-1.5 w-1.5 rounded-full bg-[#22E68C]" />{items.length} articles{news?.source === "demo" ? " · sample" : ""}</span>
          </div>
          <div className="mt-3 flex gap-1">
            {(["all", "crypto", "macro", "geopolitical"] as const).map((k) => (
              <button key={k} onClick={() => setKind(k)} className={cn("rounded-md px-2.5 py-1 font-mono text-[11.5px] font-semibold uppercase tracking-wider transition", kind === k ? "bg-white/10 text-white" : "text-mute hover:text-white")}>{k}</button>
            ))}
          </div>
          <div className="relative mt-2.5">
            <Globe2 size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <select value={country ?? ""} onChange={(e) => setCountry(e.target.value || null)} className="input h-9 appearance-none py-1 pl-8 text-[13px]">
              <option value="">All countries</option>
              {countries.map((c) => <option key={c.name} value={c.name}>{countryShort(c.name)} ({c.n})</option>)}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="p-3"><TodaysRead items={items} /></div>
          {country && (
            <div className="mx-3 mb-2 flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-xs">
              <span className="text-white">{countryShort(country)} · <span style={{ color: sentColor(heat[country]?.score ?? 0) }}>{(heat[country]?.score ?? 0) > 0.12 ? "Bullish" : (heat[country]?.score ?? 0) < -0.12 ? "Bearish" : "Neutral"}</span> · {heat[country]?.n ?? 0} stories</span>
              <button onClick={() => setCountry(null)} className="text-mute hover:text-white"><X size={13} /></button>
            </div>
          )}
          <div className="divide-y divide-white/[0.06]">
            {feed.map((n) => (
              <div key={n.id} onClick={() => { if (open === n.id) { setOpen(null); setStory(null); } else pick(n.id); }} className={cn("cursor-pointer px-4 py-3.5 transition hover:bg-white/[0.025]", open === n.id && "bg-white/[0.035]")}>
                <div className="flex items-center justify-between">
                  <span className="rounded-md border px-1.5 py-0.5 text-[11.5px] font-semibold" style={{ color: SRC_COLOR[n.source] ?? "#5EC8FF", borderColor: (SRC_COLOR[n.source] ?? "#5EC8FF") + "55", background: (SRC_COLOR[n.source] ?? "#5EC8FF") + "12" }}>{n.source}</span>
                  <span className="text-[11px] text-mute">{timeAgo(n.published).replace(" ago", "")}</span>
                </div>
                <div className="mt-1.5 text-[14px] font-medium leading-snug text-white">{n.title}</div>
                <div className="mt-1.5 flex items-center gap-2 text-[11.5px]">
                  <Label s={n.sentiment} />
                  <span className="flex items-center gap-1 truncate text-mute"><MapPin size={10} />{n.geo.label}</span>
                  <span className="ml-auto font-mono text-[#5EC8FF]">REL:{Math.round(n.impact * 100)}</span>
                </div>
                <AnimatePresence>
                  {open === n.id && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      {n.summary && <p className="mt-2 text-[12.5px] leading-relaxed text-mute">{n.summary}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {n.coins.map((c) => <Link key={c} href={`/coin/${c}`} onClick={(e) => e.stopPropagation()} className="chip text-[10px] hover:border-mint/40">{c}</Link>)}
                        {n.link.startsWith("http") && <a href={n.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="ml-auto flex items-center gap-1 text-[12px] text-[#5EC8FF] hover:underline">Read full story <ExternalLink size={11} /></a>}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
            {!news && [0, 1, 2, 3].map((k) => <div key={k} className="m-3 skeleton h-20" />)}
            {news && !feed.length && <p className="p-6 text-center text-sm text-mute">No stories for this filter.</p>}
          </div>
        </div>
      </aside>

      {/* right column */}
      <div className="absolute right-3 top-3 z-10 hidden max-h-[calc(100%-1.5rem)] w-[340px] space-y-3 overflow-y-auto xl:block">
        <AnimatePresence>{story && items.find((x) => x.id === story) && <StoryPanel key={story} n={items.find((x) => x.id === story)!} all={items} onClose={() => { setStory(null); setOpen(null); }} onPick={pick} />}</AnimatePresence>
        <Sessions />
        <Events />
      </div>

      {/* legend + more dashboards */}
      <div className="absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 lg:flex" style={{ marginLeft: 10 }}>
        <div className="flex items-center gap-4 rounded-xl border border-white/[0.08] bg-void-900/85 px-4 py-2 text-[13px] font-medium text-white backdrop-blur-xl">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#22E68C]" />Bullish</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#FF4060]" />Bearish</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#FAC43C]" />Neutral</span>
        </div>
        <button onClick={() => setMore((m) => !m)} className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-void-900/85 px-4 py-2 font-mono text-[12.5px] font-semibold text-[#5EC8FF] backdrop-blur-xl hover:text-white">{more ? <ChevronDown size={14} /> : <ChevronUp size={14} />} More Dashboards</button>
      </div>

      <AnimatePresence>
        {more && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} className="absolute bottom-[104px] left-1/2 z-20 w-[min(760px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-white/[0.08] bg-void-900/95 p-4 backdrop-blur-xl lg:ml-[20px]">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-white">Market news bias · <span className={market.bias === "Bullish" ? "text-bull" : market.bias === "Bearish" ? "text-bear" : "text-hold"}>{market.bias} {market.score >= 0 ? "+" : ""}{market.score.toFixed(2)}</span></div>
              <button onClick={() => setMore(false)} className="text-mute hover:text-white"><X size={15} /></button>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="label text-[9.5px]">Hottest countries</div>
                <div className="mt-2 space-y-1.5">
                  {countries.slice(0, 6).map((c) => (
                    <button key={c.name} onClick={() => { setCountry(c.name); setMore(false); }} className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-[13px] text-white/85 hover:bg-white/5">
                      <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: sentColor(c.score) }} />{countryShort(c.name)}</span>
                      <span className="font-mono text-xs text-mute">{c.n} · <span className="text-bull">{c.bull}</span>/<span className="text-bear">{c.bear}</span></span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="label text-[9.5px]">News-driven coin predictions · 24h</div>
                <div className="mt-2 space-y-1.5">
                  {preds.slice(0, 6).map((p) => (
                    <Link key={p.symbol} href={`/coin/${p.symbol}`} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] hover:bg-white/5">
                      <CoinIcon symbol={p.symbol} size={20} />
                      <span className="text-white">{p.symbol}</span><span className="text-xs text-mute">{p.count} stories</span>
                      <span className={cn("ml-auto font-mono text-xs", p.bias === "Bullish" ? "text-bull" : p.bias === "Bearish" ? "text-bear" : "text-mute")}>{p.expectedMove >= 0 ? "+" : ""}{p.expectedMove.toFixed(2)}%</span>
                    </Link>
                  ))}
                  {!preds.length && <p className="text-xs text-mute">No coin-specific stories yet.</p>}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
