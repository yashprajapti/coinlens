/**
 * News intelligence: sentiment scoring, coin tagging, geo-location, impact and a
 * per-coin news-driven prediction. Raw headlines come from /api/news (RSS aggregator).
 */
import { COINS } from "./coins";
import { clamp, hashStr } from "./utils";
import { COUNTRIES } from "./geo-data";

export type NewsKind = "crypto" | "macro" | "geopolitical";
export interface RawNews { title: string; link: string; source: string; published: number; summary: string; kind?: NewsKind }
export interface NewsItem extends RawNews {
  id: string;
  coins: string[];
  sentiment: number; // -1..1
  impact: number; // 0..1
  category: "Regulation" | "Macro" | "Security" | "Adoption" | "ETF & Institutions" | "Markets" | "Tech";
  kind: NewsKind;
  geo: { lat: number; lng: number; place: string; country: string | null; label: string; exact: boolean };
}

/* ------------------------------ sentiment ------------------------------ */
const POS: Record<string, number> = {
  surge: 1, surges: 1, soar: 1.2, soars: 1.2, rally: 1, rallies: 1, jump: 0.8, jumps: 0.8, climb: 0.6, climbs: 0.6, gain: 0.6, gains: 0.6, rise: 0.5, rises: 0.5,
  record: 0.7, "all-time": 0.8, ath: 0.9, bullish: 1, breakout: 0.9, rebound: 0.7, rebounds: 0.7, recover: 0.6, recovers: 0.6, recovery: 0.6,
  approve: 1, approves: 1, approved: 1, approval: 1, adopt: 0.8, adopts: 0.8, adoption: 0.7, partnership: 0.7, partners: 0.6, integrates: 0.6, integration: 0.5,
  launch: 0.5, launches: 0.5, upgrade: 0.5, inflow: 0.8, inflows: 0.8, accumulate: 0.8, accumulation: 0.8, buys: 0.7, buying: 0.6, bought: 0.6, listing: 0.6, lists: 0.5,
  wins: 0.7, win: 0.6, boost: 0.7, boosts: 0.7, optimism: 0.7, optimistic: 0.7, milestone: 0.6, growth: 0.5, expands: 0.5, expansion: 0.5, beats: 0.6, "rate cut": 0.9, cuts: 0.3,
  reserve: 0.5, treasury: 0.3, strong: 0.4, higher: 0.4, green: 0.4, positive: 0.5, clarity: 0.6, legal: 0.2, legalize: 0.9, dismissed: 0.7, victory: 0.8,
};
const NEG: Record<string, number> = {
  hack: 1.2, hacked: 1.2, exploit: 1.1, exploited: 1.1, breach: 1, stolen: 1, drain: 0.9, drained: 0.9, scam: 1, fraud: 1.1, ponzi: 1.1,
  crash: 1.2, crashes: 1.2, plunge: 1.1, plunges: 1.1, tumble: 1, tumbles: 1, slump: 0.9, slumps: 0.9, drop: 0.7, drops: 0.7, fall: 0.6, falls: 0.6, sink: 0.8, sinks: 0.8,
  dump: 0.9, "sell-off": 1, selloff: 1, liquidation: 0.8, liquidations: 0.8, liquidated: 0.8, outflow: 0.8, outflows: 0.8, bearish: 1, decline: 0.6, declines: 0.6, lower: 0.3,
  lawsuit: 0.9, sues: 0.9, sued: 0.9, charges: 0.8, charged: 0.8, investigation: 0.8, probe: 0.7, fine: 0.5, fined: 0.7, penalty: 0.7, ban: 1, bans: 1, banned: 1, crackdown: 1,
  delist: 1, delisting: 1, halt: 0.8, halts: 0.8, outage: 0.7, bankruptcy: 1.2, bankrupt: 1.2, insolvent: 1.2, collapse: 1.2, collapses: 1.2, warning: 0.5, warns: 0.6, fear: 0.6, fears: 0.6,
  risk: 0.3, risks: 0.3, concerns: 0.4, uncertainty: 0.5, "rate hike": 0.9, hikes: 0.5, inflation: 0.3, recession: 0.8, tariff: 0.6, tariffs: 0.6, sanctions: 0.6, loses: 0.6, loss: 0.5, losses: 0.6, red: 0.3, weak: 0.4,
};
const NEGATORS = /\b(not|no|never|fails? to|without|denies|rejects?|delays?|postpones?)\b/;

export function sentimentOf(text: string) {
  const t = ` ${text.toLowerCase().replace(/[“”"’‘]/g, "'")} `;
  let pos = 0, neg = 0;
  const hit = (dict: Record<string, number>) => {
    let s = 0;
    for (const [w, v] of Object.entries(dict)) {
      const re = new RegExp(`(^|[^a-z])${w.replace(/[-]/g, "\\-")}([^a-z]|$)`, "g");
      const m = t.match(re);
      if (m) s += v * Math.min(2, m.length);
    }
    return s;
  };
  pos = hit(POS);
  neg = hit(NEG);
  // "SEC rejects ETF approval" / "fails to rally" → flip positive words
  if (NEGATORS.test(t) && pos > 0) { const p = pos; pos = neg * 0.5; neg = neg + p * 0.8; }
  const raw = (pos - neg) / Math.sqrt(pos + neg + 1);
  return clamp(raw * 0.75, -1, 1);
}

/* ------------------------------ tagging ------------------------------ */
const AMBIG = new Set(["link", "ton", "telegram", "dot", "near", "uni", "sui", "atom", "render", "optimism", "stellar", "sol", "etc", "fil", "apt", "arb", "ada", "fet", "ether", "shiba", "cosmos"]);
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function tagCoins(text: string) {
  const lower = ` ${text.toLowerCase()} `;
  const out = new Set<string>();
  COINS.forEach((c) => {
    for (const a of c.aliases) {
      if (a === "telegram") continue;
      if (AMBIG.has(a)) {
        // common English words: only count an upper-case ticker ($LINK, SOL) or a capitalised name (Stellar, Cosmos)
        const cap = a[0].toUpperCase() + a.slice(1);
        const re = a.length <= 4 ? new RegExp(`(^|[^A-Za-z0-9])\\$?${esc(a.toUpperCase())}([^A-Za-z0-9]|$)`) : new RegExp(`(^|[^A-Za-z0-9])${esc(cap)}([^A-Za-z0-9]|$)`);
        if (re.test(text)) { out.add(c.symbol); break; }
        continue;
      }
      const re = new RegExp(`(^|[^a-z0-9])\\$?${esc(a)}([^a-z0-9]|$)`);
      if (re.test(lower)) { out.add(c.symbol); break; }
    }
  });
  if (out.has("BCH") && !/bitcoin cash|\bBCH\b/i.test(text)) out.delete("BCH");
  if (out.has("ETC") && out.has("ETH") && !/ethereum classic|\bETC\b/.test(text)) out.delete("ETC");
  return [...out];
}

function categorize(t: string): NewsItem["category"] {
  const s = t.toLowerCase();
  if (/\b(hack|exploit|breach|stolen|drain|phishing|vulnerab|scam|fraud)/.test(s)) return "Security";
  if (/\b(etf|blackrock|fidelity|grayscale|institution|fund|treasury|microstrategy|strategy inc|saylor|inflow|outflow)/.test(s)) return "ETF & Institutions";
  if (/\b(sec|cftc|regulat|law|bill|congress|senate|court|lawsuit|ban|license|licence|mica|compliance|tax|government|minister|parliament)/.test(s)) return "Regulation";
  if (/\b(fed|fomc|inflation|cpi|rate cut|rate hike|interest rate|dollar|treasur(y|ies) yield|recession|gdp|jobs report|tariff|powell)/.test(s)) return "Macro";
  if (/\b(adopt|payment|partnership|partners|integrat|accept|launch(es)? .* (card|pay))/.test(s)) return "Adoption";
  if (/\b(upgrade|mainnet|testnet|fork|protocol|layer|rollup|developer|validator|staking|smart contract|airdrop)/.test(s)) return "Tech";
  return "Markets";
}

/* ------------------------------ geo ------------------------------ */
/** City-level places (more precise than a country centroid) → [regex, city, country, lat, lng] */
const CITIES: [RegExp, string, string, number, number][] = [
  [/\b(sec|cftc|fed|fomc|federal reserve|powell|congress|senate|white house|washington|treasury department|irs|capitol hill)\b/i, "Washington DC", "United States of America", 38.9, -77.04],
  [/\b(new york|wall street|nyse|nasdaq|blackrock|fidelity|grayscale|jpmorgan|goldman|citi|morgan stanley|manhattan|spot etfs?|etf inflows?|etf outflows?|microstrategy|strategy inc|saylor)\b/i, "New York", "United States of America", 40.71, -74.0],
  [/\b(san francisco|silicon valley|coinbase|ripple labs|kraken|openai)\b/i, "San Francisco", "United States of America", 37.77, -122.42],
  [/\b(chicago|cme)\b/i, "Chicago", "United States of America", 41.88, -87.63],
  [/\b(miami|florida)\b/i, "Miami", "United States of America", 25.76, -80.19],
  [/\b(texas|austin|houston|dallas)\b/i, "Texas", "United States of America", 30.27, -97.74],
  [/\b(london|city of london|bank of england|fca)\b/i, "London", "United Kingdom", 51.51, -0.13],
  [/\b(brussels|european commission|mica|ecb|lagarde|european union)\b/i, "Brussels", "Belgium", 50.85, 4.35],
  [/\b(frankfurt|bundesbank|bafin)\b/i, "Frankfurt", "Germany", 50.11, 8.68],
  [/\b(zurich|zug|geneva|snb)\b/i, "Zurich", "Switzerland", 47.37, 8.54],
  [/\b(dubai|vara|abu dhabi)\b/i, "Dubai", "United Arab Emirates", 25.2, 55.27],
  [/\b(mumbai|sebi|rbi|bengaluru|bangalore)\b/i, "Mumbai", "India", 19.08, 72.88],
  [/\b(new delhi|delhi)\b/i, "New Delhi", "India", 28.61, 77.21],
  [/\b(hong kong|hkma)\b/i, "Hong Kong", "Hong Kong", 22.32, 114.17],
  [/\b(singapore|mas)\b/i, "Singapore", "Singapore", 1.35, 103.82],
  [/\b(tokyo|boj|bank of japan)\b/i, "Tokyo", "Japan", 35.68, 139.69],
  [/\b(seoul|upbit|bithumb)\b/i, "Seoul", "South Korea", 37.57, 126.98],
  [/\b(beijing|pboc)\b/i, "Beijing", "China", 39.9, 116.4],
  [/\b(shanghai|shenzhen)\b/i, "Shanghai", "China", 31.23, 121.47],
  [/\b(moscow|kremlin)\b/i, "Moscow", "Russia", 55.76, 37.62],
  [/\b(kyiv|kiev)\b/i, "Kyiv", "Ukraine", 50.45, 30.52],
  [/\b(tel aviv|jerusalem)\b/i, "Jerusalem", "Israel", 31.77, 35.21],
  [/\b(gaza)\b/i, "Gaza", "Palestine", 31.5, 34.47],
  [/\b(tehran)\b/i, "Tehran", "Iran", 35.69, 51.39],
  [/\b(istanbul|ankara)\b/i, "Istanbul", "Turkey", 41.01, 28.98],
  [/\b(riyadh)\b/i, "Riyadh", "Saudi Arabia", 24.71, 46.68],
  [/\b(lagos)\b/i, "Lagos", "Nigeria", 6.52, 3.38],
  [/\b(nairobi)\b/i, "Nairobi", "Kenya", -1.29, 36.82],
  [/\b(sao paulo|são paulo)\b/i, "São Paulo", "Brazil", -23.55, -46.63],
  [/\b(buenos aires)\b/i, "Buenos Aires", "Argentina", -34.6, -58.38],
  [/\b(toronto|ottawa)\b/i, "Toronto", "Canada", 43.65, -79.38],
  [/\b(sydney|canberra)\b/i, "Sydney", "Australia", -33.87, 151.21],
  [/\b(paris)\b/i, "Paris", "France", 48.86, 2.35],
  [/\b(berlin)\b/i, "Berlin", "Germany", 52.52, 13.4],
  [/\b(amsterdam)\b/i, "Amsterdam", "Netherlands", 52.37, 4.9],
  [/\b(san salvador|bukele)\b/i, "San Salvador", "El Salvador", 13.69, -89.22],
];
const CC: Record<string, string> = { "United States of America": "US", "United Kingdom": "UK", "United Arab Emirates": "UAE", "South Korea": "KR", "North Korea": "KP", China: "CN", India: "IN", Japan: "JP", Germany: "DE", France: "FR", Russia: "RU", Ukraine: "UA", Israel: "IL", Iran: "IR", Turkey: "TR", Brazil: "BR", Canada: "CA", Australia: "AU", Switzerland: "CH", Singapore: "SG", "Hong Kong": "HK", Belgium: "EU", Netherlands: "NL", "Saudi Arabia": "SA", Nigeria: "NG", Kenya: "KE", Argentina: "AR", "El Salvador": "SV", Palestine: "PS" };
export const countryShort = (n: string) => (n === "United States of America" ? "United States" : n === "Belgium" ? "EU · Brussels" : n);
/** word-boundary matchers per country (short/upper-case aliases are case-sensitive: "US", "EU", "Fed") */
const COUNTRY_RX = COUNTRIES.map((c) => {
  const words = [c.n, ...c.a];
  const cs = words.filter((w) => w.length <= 3 || /^[A-Z.]+$/.test(w) || ["Fed", "Treasury", "Congress", "Senate", "America", "American", "Americans", "Korean"].includes(w));
  const ci = words.filter((w) => !cs.includes(w));
  const e = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { c, ci: ci.length ? new RegExp(`(^|[^A-Za-z])(${ci.map(e).join("|")})(?![A-Za-z])`, "i") : null, cs: cs.length ? new RegExp(`(^|[^A-Za-z])(${cs.map(e).join("|")})(?![A-Za-z])`) : null };
});

const HUBS: [string, number, number][] = [
  ["New York", 40.71, -74.0], ["London", 51.51, -0.13], ["Singapore", 1.35, 103.82], ["Hong Kong", 22.32, 114.17],
  ["Dubai", 25.2, 55.27], ["Zurich", 47.37, 8.54], ["Tokyo", 35.68, 139.69], ["Seoul", 37.57, 126.98], ["San Francisco", 37.77, -122.42],
];
export const EXCHANGE_HUBS = HUBS;

function geoOf(title: string, summary: string, id: string): NewsItem["geo"] {
  const score = (t: string, w: number, acc: Map<string, number>) => {
    COUNTRY_RX.forEach(({ c, ci, cs }) => {
      if ((ci && ci.test(t)) || (cs && cs.test(t))) acc.set(c.n, (acc.get(c.n) || 0) + w);
    });
  };
  const acc = new Map<string, number>();
  score(title, 3, acc);
  score(summary, 1, acc);
  // generic US institutions (SEC, Fed…) lose to any other named country: "Nigeria's SEC…" → Nigeria
  if (acc.size > 1 && acc.has("United States of America")) acc.set("United States of America", acc.get("United States of America")! - 2.5);
  const best = [...acc.entries()].sort((a, b) => b[1] - a[1])[0];
  const text = `${title}. ${summary}`;
  const city = CITIES.find(([re, , country]) => re.test(text) && (!best || country === best[0]));
  if (city) return { place: city[1], country: city[2], lat: city[3], lng: city[4], label: `${city[1]}, ${CC[city[2]] ?? countryShort(city[2])}`, exact: true };
  if (best && best[1] > 0) {
    const c = COUNTRIES.find((x) => x.n === best[0])!;
    const j = ((Math.abs(hashStr(id)) % 100) / 100 - 0.5) * 1.6; // spread stories so dots don't stack
    return { place: countryShort(c.n), country: c.n, lat: c.lat + j, lng: c.lng - j, label: countryShort(c.n), exact: true };
  }
  const h = HUBS[Math.abs(hashStr(id)) % HUBS.length];
  return { place: "Global", country: null, lat: h[1], lng: h[2], label: "Global", exact: false };
}

const HIGH_IMPACT = /\b(etf|sec|fed|fomc|rate|blackrock|hack|exploit|ban|approv|lawsuit|reserve|treasury|bankrupt|collapse|halving|liquidat|tariff|inflation|cpi)/i;

export function enrich(raw: RawNews[]): NewsItem[] {
  const seen = new Set<string>();
  return raw
    .filter((r) => {
      const k = r.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
      if (!r.title || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => {
      const text = `${r.title}. ${r.summary}`;
      const id = String(Math.abs(hashStr(r.link || r.title)));
      const sentiment = clamp(sentimentOf(r.title) * 0.7 + sentimentOf(r.summary) * 0.3, -1, 1);
      const coins = tagCoins(text);
      const ageH = (Date.now() - r.published) / 3.6e6;
      const impact = clamp(0.25 + Math.abs(sentiment) * 0.45 + (HIGH_IMPACT.test(r.title) ? 0.25 : 0) + (coins.includes("BTC") || coins.includes("ETH") ? 0.08 : 0) - Math.max(0, ageH - 24) * 0.005, 0.05, 1);
      return { ...r, id, sentiment, coins, impact, category: categorize(text), kind: r.kind ?? "crypto", geo: geoOf(r.title, r.summary, id) };
    })
    .sort((a, b) => b.published - a.published);
}

/* ------------------------------ prediction ------------------------------ */
export interface NewsPrediction { symbol: string; score: number; count: number; bias: "Bullish" | "Bearish" | "Neutral"; confidence: number; headline?: string; expectedMove: number }

/** Impact- and recency-weighted sentiment for one coin (half-life 12h). "MARKET" = whole market */
export function predictFor(symbol: string, items: NewsItem[], vol24 = 3): NewsPrediction {
  const rel = items.filter((i) => (symbol === "MARKET" ? true : i.coins.includes(symbol)) && Date.now() - i.published < 72 * 3.6e6);
  let wSum = 0, sSum = 0;
  rel.forEach((i) => {
    const ageH = Math.max(0, (Date.now() - i.published) / 3.6e6);
    const w = i.impact * Math.pow(0.5, ageH / 12) * (symbol !== "MARKET" && i.coins.length === 1 ? 1.3 : 1);
    wSum += w;
    sSum += w * i.sentiment;
  });
  const score = wSum ? clamp(sSum / wSum, -1, 1) * clamp(Math.sqrt(rel.length) / 2, 0.35, 1) : 0;
  const top = [...rel].sort((a, b) => b.impact * Math.abs(b.sentiment) - a.impact * Math.abs(a.sentiment))[0];
  return {
    symbol, score, count: rel.length,
    bias: score > 0.12 ? "Bullish" : score < -0.12 ? "Bearish" : "Neutral",
    confidence: Math.round(clamp(35 + Math.abs(score) * 60 + Math.min(rel.length, 8) * 2.5, 0, 90)),
    headline: top?.title,
    expectedMove: score * vol24 * 0.6,
  };
}

/* ------------------------------ client fetch ------------------------------ */
let memo: { at: number; v: { items: NewsItem[]; source: "live" | "demo" } } | null = null;
export async function getNews(force = false): Promise<{ items: NewsItem[]; source: "live" | "demo" }> {
  if (!force && memo && Date.now() - memo.at < 180_000) return memo.v;
  try {
    const r = await fetch("/api/news", { cache: "no-store" });
    const j = (await r.json()) as { items: RawNews[]; source: "live" | "demo" };
    const v = { items: enrich(j.items), source: j.source };
    memo = { at: Date.now(), v };
    return v;
  } catch {
    const { SAMPLE_NEWS } = await import("./sample-news");
    const v = { items: enrich(SAMPLE_NEWS()), source: "demo" as const };
    memo = { at: Date.now(), v };
    return v;
  }
}
