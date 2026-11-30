/**
 * Why a headline moves crypto: maps each story to an event type and explains the cause → effect chain
 * (who buys or sells because of it). Direction comes from the event type when it is one-sided
 * (a hack is bearish, ETF inflows are bullish) and from the headline's own sentiment when it can go
 * either way (a Fed decision, a CPI print, a lawsuit ruling).
 */
export interface Impact { cat: string; icon: string; dir: 1 | -1 | 0; why: string }

type Rule = { cat: string; icon: string; re: RegExp; fixed?: 1 | -1; up: string; down: string };
const RULES: Rule[] = [
  { cat: "ETF flows", icon: "🏦", re: /\betf\b|inflow|outflow|blackrock|fidelity|grayscale|ibit|spot (bitcoin|ether)/i,
    up: "ETF inflows = institutions buying spot coins → steady demand that lifts price.", down: "ETF outflows = institutions selling spot → supply hits the market." },
  { cat: "Hack / exploit", icon: "🛡️", re: /\bhack|exploit|drain|stolen|breach|attack(er)?\b|rug ?pull|compromis/i, fixed: -1,
    up: "", down: "Stolen funds are usually dumped and users pull money off platforms → selling pressure and fear." },
  { cat: "Regulation", icon: "⚖️", re: /\bsec\b|regulat|lawsuit|court|judge|ban|crackdown|license|legal|bill\b|congress|senate|mica|cftc|approv|clarity act|stablecoin law/i,
    up: "Clearer / friendlier rules unlock institutional money and remove a legal overhang.", down: "Enforcement or bans scare exchanges and investors → less demand, more selling." },
  { cat: "Fed & rates", icon: "💵", re: /\bfed\b|fomc|powell|rate (cut|hike)|interest rate|yield|treasur|dovish|hawkish|central bank|ecb|rbi/i,
    up: "Lower rates / a softer Fed = cheaper money → risk assets like crypto get bought.", down: "Higher-for-longer rates = a stronger dollar and tighter liquidity → risk assets sold." },
  { cat: "Inflation & data", icon: "📊", re: /\bcpi\b|inflation|jobs report|payroll|nfp|gdp|unemployment|pce|recession/i,
    up: "Cooling inflation / soft data raises rate-cut odds → bullish for risk assets.", down: "Hot inflation or weak growth → rate cuts pushed back or recession fear → risk-off." },
  { cat: "War & geopolitics", icon: "🌍", re: /\bwar\b|missile|strike|invasion|military|conflict|sanction|tariff|ceasefire|troops|iran|israel|ukraine|russia|china|taiwan/i,
    up: "De-escalation / tariff relief brings risk appetite back.", down: "Escalation → traders dump risk assets first (crypto trades like a high-beta risk asset)." },
  { cat: "Listing / adoption", icon: "🚀", re: /\blist(s|ed|ing)\b|launch|partnership|integrat|adopt|treasury|buys? \d|acquir|reserve|payments?|mainnet|upgrade/i,
    up: "New access or buyers (listing, company treasury, adoption) → fresh demand for the coin.", down: "A delay or failed launch disappoints holders → some sell." },
  { cat: "Delisting / unlocks", icon: "🔓", re: /delist|unlock|vesting|token release|dilut|halt(ed)? (trading|withdrawals)/i, fixed: -1,
    up: "", down: "New supply (unlock) or lost access (delisting) → more sellers than buyers." },
  { cat: "Liquidations", icon: "💥", re: /liquidat|leverage|short squeeze|long squeeze|funding rate|open interest/i,
    up: "Shorts being liquidated force buy-backs → price squeezes higher.", down: "Longs being liquidated force selling → cascades lower." },
  { cat: "Whales & flows", icon: "🐋", re: /whale|exchange (inflow|outflow|reserve)|moved .* to (binance|coinbase)|accumulat|miners? (sell|dump)/i,
    up: "Coins leaving exchanges / whale accumulation = less supply for sale.", down: "Coins sent to exchanges usually get sold → supply overhang." },
  { cat: "Stocks & dollar", icon: "📈", re: /nasdaq|s&p|stocks?|equit|dow jones|dollar|dxy|gold/i,
    up: "Strong stocks / weak dollar = risk-on backdrop crypto usually follows.", down: "Falling stocks / strong dollar = risk-off; crypto usually follows down." },
];

export function impactOf(title: string, sentiment: number): Impact {
  const r = RULES.find((x) => x.re.test(title));
  const sd: 1 | -1 | 0 = sentiment > 0.08 ? 1 : sentiment < -0.08 ? -1 : 0;
  if (!r) return { cat: "Market news", icon: "📰", dir: sd, why: sd === 1 ? "Positive tone improves sentiment → buyers more willing." : sd === -1 ? "Negative tone hurts sentiment → sellers more active." : "Informational — no clear buy or sell pressure." };
  const dir: 1 | -1 | 0 = r.fixed ?? sd;
  return { cat: r.cat, icon: r.icon, dir, why: dir === 1 ? r.up : dir === -1 ? r.down : `${r.up.split("→")[0].trim()} — tone of this story is neutral, so direction isn't clear yet.` };
}
