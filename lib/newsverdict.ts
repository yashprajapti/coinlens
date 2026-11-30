/** Turns the live news flow into a verdict (like the chart verdict): bias, confidence, lanes, drivers, coins, risks. */
import { COINS } from "./coins";
import { predictFor, type NewsItem, type NewsKind } from "./news";
import { impactOf } from "./newsimpact";
import { sessionState, upcomingEvents, type MacroEvent } from "./sessions";

export type NewsBias = "BULLISH" | "BEARISH" | "NEUTRAL";
export interface NewsVerdict {
  bias: NewsBias;
  score: number; // -1..1
  confidence: number; // 0..100
  stories: number;
  lanes: { kind: NewsKind; label: string; score: number; n: number }[];
  drivers: { title: string; source: string; place: string; sentiment: number; impact: number; link: string; cat: string; icon: string; dir: 1 | -1 | 0; why: string; ago: number }[];
  /** plain-language reasons for the bias (cause → effect), strongest first */
  why: string[];
  /** does price agree with the news? */
  check: { market24h: number; agrees: boolean | null; text: string } | null;
  coins: { symbol: string; bias: "Bullish" | "Bearish" | "Neutral"; move: number; n: number }[];
  risks: string[];
  playbook: string[];
  session: string;
  nextEvent: MacroEvent | null;
  at: number;
}

const LABEL: Record<NewsKind, string> = { crypto: "Crypto", macro: "Macro", geopolitical: "Geopolitics" };

export function buildNewsVerdict(items: NewsItem[], vols: Record<string, number> = {}, market?: { change24h: number }): NewsVerdict {
  const fresh = items.filter((n) => Date.now() - n.published < 24 * 3.6e6);
  const pool = fresh.length >= 6 ? fresh : items;
  const mk = predictFor("MARKET", pool);
  const lanes = (["crypto", "macro", "geopolitical"] as NewsKind[]).map((k) => {
    const x = pool.filter((n) => n.kind === k);
    const w = x.reduce((a, n) => a + n.impact, 0) || 1;
    return { kind: k, label: LABEL[k], n: x.length, score: x.reduce((a, n) => a + n.sentiment * n.impact, 0) / w };
  });
  const dir = Math.sign(mk.score);
  const agree = lanes.filter((l) => l.n > 0 && Math.sign(l.score) === dir && Math.abs(l.score) > 0.05).length;
  const active = lanes.filter((l) => l.n > 0).length || 1;
  const bias: NewsBias = mk.score > 0.12 ? "BULLISH" : mk.score < -0.12 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(Math.min(88, 42 + Math.min(1, Math.abs(mk.score) / 0.35) * 30 + (agree / active) * 12 + Math.min(pool.length, 30) / 30 * 6));
  const w = (n: NewsItem) => n.impact * (0.4 + Math.abs(n.sentiment)) * Math.pow(0.5, Math.max(0, Date.now() - n.published) / 3.6e6 / 12);
  const ranked = [...pool].sort((a, b) => w(b) - w(a)).map((n) => ({ n, im: impactOf(n.title, n.sentiment) }));
  const withDir = ranked.filter((x) => x.im.dir === (dir || 1));
  const against = ranked.filter((x) => x.im.dir === -(dir || 1));
  const pick = dir === 0 ? ranked.slice(0, 5) : [...withDir.slice(0, 4), ...against.slice(0, 2)];
  const drivers = (pick.length ? pick : ranked.slice(0, 5)).map(({ n, im }) => ({ title: n.title, source: n.source, place: n.geo.label, sentiment: n.sentiment, impact: n.impact, link: n.link, ...im, ago: n.published }));
  // why: group the weight by event type
  const byCat = new Map<string, { icon: string; up: number; down: number; why: [string, string] }>();
  ranked.slice(0, 25).forEach(({ n, im }) => {
    const e = byCat.get(im.cat) ?? { icon: im.icon, up: 0, down: 0, why: ["", ""] as [string, string] };
    if (im.dir === 1) { e.up += w(n); if (!e.why[0]) e.why[0] = im.why; }
    if (im.dir === -1) { e.down += w(n); if (!e.why[1]) e.why[1] = im.why; }
    byCat.set(im.cat, e);
  });
  const cats = [...byCat.entries()].map(([cat, e]) => ({ cat, ...e, net: e.up - e.down })).filter((c) => Math.abs(c.net) > 0.02).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  const named = cats.filter((c) => c.cat !== "Market news");
  const pool2 = named.length >= 2 ? named : cats;
  const pro = pool2.filter((c) => Math.sign(c.net) === (dir || 1)), con = pool2.filter((c) => Math.sign(c.net) === -(dir || 1));
  const why: string[] = [];
  if (dir !== 0 && bias !== "NEUTRAL") {
    pro.slice(0, 3).forEach((c) => why.push(`${c.icon} ${c.cat}: ${dir === 1 ? c.why[0] : c.why[1]}`));
    if (con[0]) why.push(`Against it — ${con[0].icon} ${con[0].cat}: ${dir === 1 ? con[0].why[1] : con[0].why[0]}`);
  } else {
    const up = cats.filter((c) => c.net > 0)[0], dn = cats.filter((c) => c.net < 0)[0];
    why.push(up && dn ? `Bullish ${up.icon} ${up.cat.toLowerCase()} news is cancelled out by bearish ${dn.icon} ${dn.cat.toLowerCase()} news — no side has the upper hand.` : "No high-impact story in the last 24h — the news flow is quiet, so it isn't pushing price either way.");
    if (up) why.push(`${up.icon} ${up.cat}: ${up.why[0]}`);
    if (dn) why.push(`${dn.icon} ${dn.cat}: ${dn.why[1]}`);
  }
  const check = market && Number.isFinite(market.change24h)
    ? (() => {
        const m = market.change24h, pd = m > 0.7 ? 1 : m < -0.7 ? -1 : 0;
        if (bias === "NEUTRAL") return { market24h: m, agrees: null, text: `Market ${m >= 0 ? "+" : ""}${m.toFixed(1)}% in 24h while news is neutral — price is being driven by flows / technicals, not headlines.` };
        if (pd === 0) return { market24h: m, agrees: null, text: `Market is flat (${m >= 0 ? "+" : ""}${m.toFixed(1)}%) despite ${bias.toLowerCase()} news — not reacted yet, or already priced in. Let the chart confirm.` };
        return pd === dir
          ? { market24h: m, agrees: true, text: `Price agrees: market ${m >= 0 ? "+" : ""}${m.toFixed(1)}% in 24h, in line with the ${bias.toLowerCase()} news.` }
          : { market24h: m, agrees: false, text: `Price disagrees: news is ${bias.toLowerCase()} but the market is ${m >= 0 ? "+" : ""}${m.toFixed(1)}% — the tape is stronger than the headlines. Trust price, size down.` };
      })()
    : null;
  const coins = COINS.map((c) => predictFor(c.symbol, pool, vols[c.symbol] ?? 3))
    .filter((p) => p.count > 0)
    .sort((a, b) => Math.abs(b.score) * Math.sqrt(b.count) - Math.abs(a.score) * Math.sqrt(a.count))
    .slice(0, 6)
    .map((p) => ({ symbol: p.symbol, bias: p.bias, move: p.expectedMove, n: p.count }));
  const ev = upcomingEvents(new Date(), 4);
  const next = ev[0] ?? null;
  const days = next ? (+next.date - Date.now()) / 86400e3 : 99;
  const risks: string[] = [];
  if (next && days < 3) risks.push(`${next.name} ${days < 1 ? "today" : `in ${Math.ceil(days)} day${Math.ceil(days) > 1 ? "s" : ""}`} — expect a volatility spike; size down or wait for the print.`);
  const geo = lanes.find((l) => l.kind === "geopolitical");
  if (geo && geo.n >= 3 && geo.score < -0.1) risks.push("Geopolitical headlines are negative — risk-off moves can hit crypto fast.");
  const macro = lanes.find((l) => l.kind === "macro");
  if (macro && crypto(lanes) && Math.sign(macro.score) !== Math.sign(crypto(lanes)!.score) && Math.abs(macro.score) > 0.1) risks.push("Macro and crypto news point in opposite directions — expect choppy price action.");
  if (!risks.length) risks.push("No major scheduled risk in the next 72 hours.");
  const bull = coins.filter((c) => c.bias === "Bullish").map((c) => c.symbol), bear = coins.filter((c) => c.bias === "Bearish").map((c) => c.symbol);
  const playbook =
    bias === "BULLISH"
      ? [`News supports longs${bull.length ? ` — strongest on ${bull.slice(0, 3).join(", ")}` : ""}.`, "Take longs only when the chart verdict shows a live setup.", "Avoid fresh shorts unless the chart gives a clean breakdown."]
      : bias === "BEARISH"
        ? [`News leans risk-off${bear.length ? ` — weakest: ${bear.slice(0, 3).join(", ")}` : ""}.`, "Prefer shorts / stay flat; only long A+ setups with tight risk.", "Protect open longs — move stops to break-even where possible."]
        : ["News flow is mixed — it isn't a reason to trade on its own.", "Let the chart verdict decide; news is not adding an edge right now.", bull.length ? `Relative strength: ${bull.slice(0, 3).join(", ")}.` : "Watch for a fresh high-impact headline to break the balance."];
  const st = sessionState();
  const session = st.now.length ? `${st.now.map((x) => x.s.name).join(" + ")} session open` : `Next: ${st.next.s.name} (${st.next.s.city})`;
  return { bias, score: mk.score, confidence, stories: pool.length, lanes, drivers, why, check, coins, risks, playbook, session, nextEvent: next, at: Date.now() };
}
const crypto = (l: NewsVerdict["lanes"]) => l.find((x) => x.kind === "crypto");
