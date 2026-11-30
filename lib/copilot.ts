/**
 * Copilot brain: understands trading questions (English, Hindi, Hinglish — typed or spoken), runs the real engine,
 * and answers from computed facts in ONE complete reply: verdict + plan + other timeframes + news + position size.
 * The optional LLM only rephrases these facts.
 */
import { runAnalysis, getMacro, scan, ALL_SYMBOLS, type Analysis } from "./analysis";
import { COINS, resolveCoin, TIMEFRAMES, type Timeframe } from "./coins";
import { trackRecord, type Verdict } from "./engine";
import { getDerivatives, getFearGreed, getGlobal, getTickers, getAllTickers, type Derivatives } from "./market";
import { getNews, predictFor, tagCoins } from "./news";
import { buildNewsVerdict, type NewsVerdict } from "./newsverdict";
import { normalizeHindi, wantHindi, type Lang } from "./hinglish";
import { fmtPct, fmtPrice } from "./utils";
import { inr, inrSize } from "./risk";
import type { RiskCfg } from "./store";

export interface CopilotCard { symbol: string; tf: Timeframe; action: string; confidence: number; price: number; entry?: number; stop?: number; tp1?: number; tp2?: number; tp3?: number; verdict?: Verdict; mtf?: { tf: Timeframe; action: string; confidence: number }[]; newsBias?: string }
export interface ChatSection { title: string; tone: "bull" | "bear" | "neutral" | "info"; text: string }
export interface CopilotAnswer { text: string; facts: string; cards: CopilotCard[]; suggestions: string[]; news?: NewsVerdict; speech: string; hi: boolean; sections?: ChatSection[] }

const GLOSSARY: [RegExp, string][] = [
  [/\brsi\b/, "**RSI (Relative Strength Index)** measures momentum on a 0–100 scale. Above **70** = overbought (pullback risk), below **30** = oversold (bounce potential). CoinLens also looks for **RSI divergence** — price makes a new high/low but RSI doesn't, an early reversal hint."],
  [/\bmacd\b/, "**MACD** is the gap between the 12- and 26-period EMAs, with a 9-period signal line. A cross **above** the signal line is bullish momentum, **below** is bearish. Crosses far from zero are stronger reversal signs; the histogram shows whether momentum is growing or fading."],
  [/order ?block/, "An **order block** is the last opposite-colour candle before a strong impulsive move — a zone where large players likely filled orders. Price often reacts when it returns there. CoinLens only keeps **unmitigated** blocks (price hasn't closed through them since)."],
  [/fvg|fair value gap|imbalance/, "A **fair value gap (FVG)** is a three-candle imbalance where candle 1's high and candle 3's low don't overlap. Price tends to come back and fill it, so open gaps act like magnets and support/resistance."],
  [/bos|choch|break of structure|change of character|market structure/, "**Market structure**: higher highs + higher lows = uptrend, lower highs + lower lows = downtrend. A **BOS** (break of structure) confirms the trend continuing; a **CHoCH** (change of character) is the first break against it — an early reversal signal."],
  [/liquidity|sweep|stop hunt/, "A **liquidity sweep** is when price pokes beyond an obvious swing high/low (where stops sit), then snaps back inside. It often marks a reversal, because the move was fuelled by stops, not real demand."],
  [/bollinger/, "**Bollinger Bands** are a 20-period average ± 2 standard deviations. A **squeeze** (bands very narrow) often comes before a big move; a close outside with expanding bands is a breakout; tags of a band in a range are mean-reversion spots."],
  [/supertrend/, "**Supertrend** is an ATR-based trailing line. Price above it (green) = uptrend, below (red) = downtrend. A flip is a clean trend-change signal and the line itself works as a trailing stop."],
  [/ichimoku/, "**Ichimoku Cloud**: price above the cloud = bullish bias, below = bearish, inside = no edge. A Tenkan-sen cross above Kijun-sen adds momentum confirmation."],
  [/\badx\b/, "**ADX** measures trend *strength* (not direction). Above **25** = trending, below **20** = ranging. +DI above −DI means the trend is up."],
  [/funding/, "**Funding rate** is what perpetual-futures longs pay shorts (or vice versa). Very positive funding = crowded longs (squeeze risk down); negative = crowded shorts (short-squeeze fuel)."],
  [/open interest|\boi\b/, "**Open interest** is the total size of open futures positions. Rising OI with rising price = new longs (healthy trend); rising OI with falling price = new shorts; falling OI = positions closing."],
  [/\bvwap\b/, "**VWAP** is the volume-weighted average price. Price above VWAP means buyers are in control over that window; many traders use it as dynamic support/resistance."],
  [/\batr\b/, "**ATR (Average True Range)** is the average candle range — a volatility gauge. CoinLens clamps every stop between 0.9× and 3× ATR so it's neither inside the noise nor absurdly wide."],
  [/risk.?reward|\br:r\b|\brr\b/, "**Risk:reward** compares what you can lose (entry→stop) with what you can make (entry→target). CoinLens banks 50% at **0.8R** (stop then moves to entry) and lets the rest run to **4R** — on 10 coins, Jan 2022 – Sep 2026, ~59–61% of trades reached TP1 with a positive average after fees."],
  [/fear.*greed/, "The **Fear & Greed Index** (0–100) blends volatility, momentum, social data and dominance. CoinLens uses it contrarian at extremes: ≤20 is a buy-zone signal, ≥80 is a take-profit warning."],
];

function detectTf(q: string): Timeframe | null {
  const M = "\\s?m(in(ute)?s?)?\\b";
  if (new RegExp("\\b5" + M).test(q)) return "5m";
  if (new RegExp("\\b(10|15)" + M).test(q) || /scalp/.test(q)) return "15m"; // Binance has no 10m candles → nearest is 15m
  if (new RegExp("\\b30" + M).test(q) || /half.?hour/.test(q)) return "30m";
  if (new RegExp("\\b90" + M).test(q) || /\b(1\.5 ?h\w*|2 ?h(our|r|rs)?)\b/.test(q)) return "2h"; // no 90m candles → 2H
  if (/\b12 ?h(our|r|rs)?\b/.test(q)) return "12h";
  if (/\b6 ?h(our|r|rs)?\b/.test(q)) return "6h";
  if (/\b4 ?h(our|r|rs)?\b|swing/.test(q)) return "4h";
  if (/\b1 ?h(our|r)?\b|intraday|hourly/.test(q)) return "1h";
  if (/\b(1 ?d|daily|day|long.?term|position|week|month)\b/.test(q)) return "1d";
  return null;
}

/** sound-alike matching for spoken / misspelled names: "ithiriyam" → ETH, "bitkoin" → BTC, "solaana" → SOL */
const skel = (w: string) => w.toLowerCase().replace(/c/g, "k").replace(/ph/g, "f").replace(/[gz]/g, "j").replace(/w/g, "v").replace(/[aeiouyh]/g, "").replace(/(.)\1+/g, "$1");
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const NAME_SKEL = COINS.flatMap((c) => [c.name, ...c.aliases].filter((n) => n.length >= 5).map((n) => ({ s: c.symbol, k: skel(n.replace(/\s+/g, "")) }))).filter((x) => x.k.length >= 3);
export function fuzzyCoins(raw: string) {
  const out = new Set<string>();
  for (const w of raw.match(/[A-Za-z]{4,}/g) || []) {
    if (/^(blockchain|crypto\w*|market|trading|trader|token|coins?|chart|candle|signal|setup|price|money|profit|loss|thanks?)$/i.test(w)) continue;
    const k = skel(w);
    if (k.length < 3) continue;
    const hit = NAME_SKEL.find((x) => x.k === k) ?? (k.length >= 5 ? NAME_SKEL.find((x) => Math.abs(x.k.length - k.length) <= 1 && lev(x.k, k) <= 1) : undefined);
    if (hit) out.add(hit.s);
  }
  return [...out];
}

async function detectCoins(raw: string) {
  const out = new Set(tagCoins(raw));
  (raw.match(/\$?\b[A-Z]{2,10}\b/g) || []).forEach((w) => {
    const s = w.replace("$", "");
    if (COINS.some((c) => c.symbol === s)) out.add(s);
  });
  if (!out.size) fuzzyCoins(raw).forEach((c) => out.add(c));
  if (!out.size) {
    const words = (raw.toUpperCase().match(/\b[A-Z0-9]{2,10}\b/g) || []).filter((w) => !["I", "IS", "IT", "TO", "ON", "IN", "OR", "AND", "THE", "FOR", "BUY", "SELL", "NOW", "USD", "USDT", "KYA", "HAI", "HE", "ME", "MAI", "RSI", "MACD", "ATR", "ADX", "EMA", "SMA", "FVG", "BOS", "VWAP", "OI", "TP", "SL", "AI", "1H", "4H", "1D", "15M", "5M", "PE", "KA", "KI", "KO", "SE", "HO", "AB", "YE", "LE", "LU", "KAR", "AUR", "BHAI", "ABHI", "NEWS", "LONG", "SHORT", "WHAT", "WHY", "HOW", "BEST", "TOP", "SETUP", "PLAN", "TRADE"].includes(w));
    if (words.length) {
      const all = await getAllTickers();
      words.forEach((w) => { if (all.some((t) => t.symbol === w)) out.add(w); });
    }
  }
  return [...out].slice(0, 4);
}

const BUY = /\b(buy|long|enter|entry|kharid\w*|lena|le lu|le lo|lu kya|invest|accumulate|bullish)\b/;
const SELL = /\b(sell|short|bech\w*|exit|dump|bearish)\b/;

const card = (a: Analysis, extra: Partial<CopilotCard> = {}): CopilotCard | null =>
  a.verdict ? { symbol: a.symbol, tf: a.tf, action: a.verdict.action, confidence: a.verdict.confidence, price: a.verdict.price, entry: a.verdict.levels?.entry, stop: a.verdict.levels?.stop, tp1: a.verdict.levels?.tp1, tp2: a.verdict.levels?.tp2, tp3: a.verdict.levels?.tp3, verdict: a.verdict, ...extra } : null;

const T = (hi: boolean, en: string, h: string) => (hi ? h : en);
const pctOf = (x: number, p: number) => fmtPct(((x - p) / p) * 100);

/**
 * The "what's actually happening" paragraph — a friendly, scenario-style read of the chart (momentum, pullback,
 * breakout / breakdown levels, news), written from the engine's live numbers so it works even without an AI key.
 */
function narrative(a: Analysis, news: { bias: string; count: number; top: string[] }, hi: boolean) {
  const v = a.verdict!, I = v.indicators, r = v.read, px = v.price, tf = a.tf.toUpperCase();
  const up = v.resistance.filter((x) => x > px).sort((x, y) => x - y)[0] ?? r?.rangeHi;
  const dn = v.support.filter((x) => x < px).sort((x, y) => y - x)[0] ?? r?.rangeLo;
  const momUp = I.macdHist > 0 && I.rsi > 52, momDn = I.macdHist < 0 && I.rsi < 48;
  const trend = r?.votes[0]?.dir ?? 0;
  const near = (lvl?: number) => (lvl ? Math.abs(lvl - px) / Math.max(v.atr, 1e-9) : 99);
  const s: string[] = [];
  // 1. where price is
  s.push(T(hi,
    `${a.symbol} is at $${fmtPrice(px)} on the ${tf}${v.regime.includes("Ranging") || v.regime.includes("no clear") ? ", chopping inside a range" : v.regime.includes("uptrend") ? ", in an uptrend" : v.regime.includes("downtrend") ? ", in a downtrend" : ""}${r ? ` (${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)})` : ""}.`,
    `${a.symbol} abhi $${fmtPrice(px)} pe hai ${tf} pe${v.regime.includes("Ranging") || v.regime.includes("no clear") ? " — range me ghoom raha hai" : v.regime.includes("uptrend") ? " — uptrend me" : v.regime.includes("downtrend") ? " — downtrend me" : ""}${r ? ` (${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)})` : ""}.`));
  // 2. momentum
  s.push(momUp
    ? T(hi, `Momentum is building up (RSI ${I.rsi.toFixed(0)}, MACD turning positive)${I.rsi > 68 ? " but it's getting stretched — a pullback first wouldn't surprise me" : ""}.`, `Momentum upar ki taraf ban raha hai (RSI ${I.rsi.toFixed(0)}, MACD positive)${I.rsi > 68 ? " — par thoda zyada khinch gaya hai, pehle pullback aa sakta hai" : ""}.`)
    : momDn
      ? T(hi, `Momentum is fading to the downside (RSI ${I.rsi.toFixed(0)}, MACD negative)${I.rsi < 32 ? " — oversold, so a bounce can come before any further drop" : ""}.`, `Momentum neeche ki taraf hai (RSI ${I.rsi.toFixed(0)}, MACD negative)${I.rsi < 32 ? " — oversold hai, aage girne se pehle ek bounce aa sakta hai" : ""}.`)
      : T(hi, `Momentum is flat right now (RSI ${I.rsi.toFixed(0)}) — no side is in control.`, `Abhi momentum flat hai (RSI ${I.rsi.toFixed(0)}) — koi side control me nahi.`));
  // 3. the two scenarios
  if (up && dn) s.push(T(hi,
    `If a ${tf} candle closes above ${fmtPrice(up)}${near(up) < 1 ? " (very close)" : ""}, that's a breakout and momentum can carry it further${trend === 1 ? " — it's with the daily trend, so this is the likelier path" : ""}. If ${fmtPrice(dn)} breaks instead, expect a pullback / breakdown toward the next support${trend === -1 ? " — with the daily trend down, this is the likelier path" : ""}.`,
    `Agar ${tf} candle ${fmtPrice(up)} ke upar close kare${near(up) < 1 ? " (bilkul paas hai)" : ""} to breakout hoga aur momentum aage le ja sakta hai${trend === 1 ? " — daily trend bhi upar hai, isliye ye zyada sambhav hai" : ""}. Agar ${fmtPrice(dn)} toota to pullback / breakdown agle support tak aa sakta hai${trend === -1 ? " — daily trend neeche hai, isliye ye zyada sambhav hai" : ""}.`));
  // 4. news
  if (news.count) s.push(T(hi, `News flow is ${news.bias.toLowerCase()} (${news.count} ${news.count === 1 ? "story" : "stories"}${news.top[0] ? `, e.g. “${news.top[0]}”` : ""}).`, `News ${news.bias.toLowerCase()} hai (${news.count} khabrein${news.top[0] ? `, jaise “${news.top[0]}”` : ""}).`));
  return s.join(" ");
}

/** One complete, structured answer for a coin */
function coinAnswer(a: Analysis, others: Analysis[], news: { bias: string; score: number; count: number; top: string[] }, ctx: { balance: number; riskPct: number; hi: boolean; q: string; risk?: RiskCfg }) {
  const v = a.verdict!, L = v.levels, hi = ctx.hi;
  const tfl = TIMEFRAMES.find((t) => t.id === a.tf)!.label;
  const out: string[] = [];
  // 1. the answer in one line
  const asksBuy = BUY.test(ctx.q), asksSell = SELL.test(ctx.q);
  const where = /\b(kahan|kaha|kahaan|where|kis level|which level|kis price|what price|at what|kab|when)\b/.test(ctx.q);
  out.push(narrative(a, news, hi) + "\n");
  if (v.action === "WAIT")
    out.push(T(hi, `**Not now — no validated setup on ${a.symbol}.** ${asksBuy || asksSell ? "Taking this trade now would be a guess, not an edge." : ""}`, `**Abhi nahi — ${a.symbol} pe koi validated setup nahi hai.** ${asksBuy || asksSell ? "Abhi trade lena guess hoga, edge nahi." : ""}`));
  else if ((asksBuy && v.action === "SHORT") || (asksSell && v.action === "LONG"))
    out.push(T(hi, `**Careful — the engine says ${v.action}, the opposite of what you asked.**`, `**Dhyan se — engine ${v.action} bol raha hai, aapke sawaal ka ulta.**`));
  else out.push(T(hi, `**Yes — ${v.action} setup is live on ${a.symbol}** (${v.setup?.name ?? ""}).`, `**Haan — ${a.symbol} pe ${v.action} setup live hai** (${v.setup?.name ?? ""}).`));
  const stl = v.action !== "WAIT" && v.strength ? ` · **${v.strength.label}** (${Math.round(v.strength.hit * 100)}% ${T(hi, "hit TP1 in", "ne TP1 hit kiya,")} ${v.strength.n} ${T(hi, "tested trades", "tested trades me")})` : "";
  out.push(`Price **$${fmtPrice(v.price)}** · ${tfl}${stl}`);
  // 2. plan
  if (L) {
    out.push(
      T(hi, "\n**Trade plan**", "\n**Trade plan**"),
      `- ${T(hi, "Entry", "Entry")}: **${fmtPrice(Math.min(...L.entryZone))} – ${fmtPrice(Math.max(...L.entryZone))}**`,
      `- Stop-loss: **${fmtPrice(L.stop)}** (${pctOf(L.stop, L.entry)})`,
      `- TP1 **${fmtPrice(L.tp1)}** (${L.rr[0]}R) → ${T(hi, "book 50%, move stop to entry", "50% book karo, SL entry pe le aao")}`,
      `- TP2 **${fmtPrice(L.tp2)}** (${L.rr[1]}R) → ${T(hi, "close the rest", "baaki close")}`,
    );
    if (ctx.risk) {
      const z = inrSize(ctx.risk, L.entry, L.stop);
      out.push(`- ${T(hi, "Your size", "Aapka size")} (${inr(ctx.risk.capitalInr)}, ${ctx.risk.riskPct}% risk): **${fmtPrice(z.qty)} ${a.symbol}** ≈ ${inr(z.notionalInr)} · ${T(hi, "max loss", "max loss")} **${inr(z.riskInr)}**`);
    } else {
      const riskAmt = (ctx.balance * ctx.riskPct) / 100, qty = riskAmt / Math.abs(L.entry - L.stop);
      out.push(`- Size (${ctx.riskPct}% risk of ${Math.round(ctx.balance).toLocaleString("en-US")} USDT): **${fmtPrice(qty)} ${a.symbol}** ≈ $${(qty * L.entry).toFixed(0)} · max loss ≈ ${riskAmt.toFixed(0)} USDT`);
    }
  } else if (v.watch && v.watch.dir !== 0) {
    out.push(T(hi, `\n**What would make it a trade:** a ${v.watch.tf} close ${v.watch.dir === 1 ? "above" : "below"} **${fmtPrice(v.watch.level)}** (${v.watch.distAtr.toFixed(1)} ATR away) → ${v.watch.dir === 1 ? "LONG" : "SHORT"}.`, `\n**Trade kab banega:** ${v.watch.tf} candle **${fmtPrice(v.watch.level)}** ke ${v.watch.dir === 1 ? "upar" : "neeche"} close ho (${v.watch.distAtr.toFixed(1)} ATR door) → ${v.watch.dir === 1 ? "LONG" : "SHORT"}.`));
  } else if (!where) {
    const dd = v.read?.votes[0]?.dir ?? 0;
    out.push(dd === 0
      ? T(hi, "\n**Daily trend is mixed** — CoinLens doesn't trade until price, EMA50 and EMA200 line up.", "\n**Daily trend mixed hai** — jab tak price, EMA50 aur EMA200 line up nahi hote, trade nahi.")
      : T(hi, `\n**Daily trend is ${dd === 1 ? "up" : "down"}, but no tested ${dd === 1 ? "long" : "short"} trigger has fired here** — wait for a breakout / retest setup instead of chasing.`, `\n**Daily trend ${dd === 1 ? "upar" : "neeche"} hai, par abhi koi tested ${dd === 1 ? "long" : "short"} trigger nahi bana** — breakout / retest setup ka wait karo, peeche mat bhaago.`));
  }
  // 2a. no validated trade → still give the read: lean, range, scalp plan (honest about its hit rate)
  if (!L && v.read) {
    const r = v.read;
    out.push(T(hi, `\n**Market read (${tfl}): ${r.label}**${r.lean ? ` · ${r.agree}/5 signals agree` : ""} · range ${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)} · VWAP ${fmtPrice(r.vwap)}`, `\n**Market read (${tfl}): ${r.lean === 1 ? "LONG ki taraf jhukav" : r.lean === -1 ? "SHORT ki taraf jhukav" : "koi jhukav nahi (range)"}**${r.lean ? ` · 5 me se ${r.agree} signals saath` : ""} · range ${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)} · VWAP ${fmtPrice(r.vwap)}`));
    out.push(`- ${T(hi, "If you scalp", "Scalp karna ho to")}: ${r.plan.text} _(${T(hi, "leans were right", "aise jhukav")} ~${Math.round((r.hit ?? 0.5) * 100)}% ${T(hi, "of the time in tests", "baar sahi nikle testing me")})_`);
  }
  // 2b. "where should I short / long?" — answer the exact question even when there's no trade
  const side = asksSell && !asksBuy ? -1 : asksBuy && !asksSell ? 1 : 0;
  if (where && !L) {
    const R = v.resistance.slice(0, 2).map(fmtPrice).join(", "), S = v.support.slice(0, 2).map(fmtPrice).join(", ");
    const w = v.watch;
    if (side !== 0 && w && w.dir === side) out.push(T(hi, `\n**Where to ${side === 1 ? "long" : "short"}:** only after a ${w.tf} candle **closes ${side === 1 ? "above" : "below"} ${fmtPrice(w.level)}**. Stop goes ~1.5 ATR ${side === 1 ? "below" : "above"} that close; I'll give the exact levels (and Telegram you) the moment it happens.`, `\n**${side === 1 ? "Long" : "Short"} kahan:** sirf jab ${w.tf} candle **${fmtPrice(w.level)} ke ${side === 1 ? "upar" : "neeche"} close** ho. Stop us close se ~1.5 ATR ${side === 1 ? "neeche" : "upar"}; jaise hi hoga, exact levels (aur Telegram alert) de dunga.`));
    else if (side !== 0 && w && w.dir === -side) out.push(T(hi, `\n**${side === 1 ? "Longing" : "Shorting"} here fights the daily trend** (it's ${w.dir === 1 ? "up" : "down"}) — in testing those trades lost money, so CoinLens won't call one. ${side === -1 ? `Sellers usually show up near resistance **${R || "—"}**` : `Buyers usually show up near support **${S || "—"}**`}, but that's a level to watch, not a setup. The trade that *is* on the table: **${w.dir === 1 ? "LONG" : "SHORT"} on a ${w.tf} close ${w.dir === 1 ? "above" : "below"} ${fmtPrice(w.level)}**.`, `\n**Yahan ${side === 1 ? "long" : "short"} karna daily trend ke khilaaf hai** (trend ${w.dir === 1 ? "up" : "down"} hai) — testing me aise trades loss me gaye, isliye CoinLens ye call nahi dega. ${side === -1 ? `Resistance **${R || "—"}** ke paas sellers aa sakte hain` : `Support **${S || "—"}** ke paas buyers aa sakte hain`}, par wo sirf dekhne wala level hai, setup nahi. Asli trade: **${w.dir === 1 ? "LONG" : "SHORT"} jab ${w.tf} candle ${fmtPrice(w.level)} ke ${w.dir === 1 ? "upar" : "neeche"} close ho**.`));
    else out.push(T(hi, `\n**Levels to watch:** resistance **${R || "—"}** · support **${S || "—"}**. With the daily trend mixed there's no side to take yet — wait until price, EMA50 and EMA200 line up.`, `\n**Dekhne wale levels:** resistance **${R || "—"}** · support **${S || "—"}**. Daily trend mixed hai, abhi koi side lena theek nahi — price, EMA50 aur EMA200 line up hone do.`));
  }
  if (!where) out.push(T(hi, `\n**Key levels:** support ${v.support.slice(0, 2).map(fmtPrice).join(", ") || "—"} · resistance ${v.resistance.slice(0, 2).map(fmtPrice).join(", ") || "—"}`, `\n**Key levels:** support ${v.support.slice(0, 2).map(fmtPrice).join(", ") || "—"} · resistance ${v.resistance.slice(0, 2).map(fmtPrice).join(", ") || "—"}`));

  // 3. why
  out.push(T(hi, "\n**Why**", "\n**Kyun**"), ...v.reasons.slice(0, 3).map((r) => `- ${r}`));
  // 4. other timeframes + news in one line each
  if (others.length) out.push(T(hi, "\n**Other timeframes:** ", "\n**Doosre timeframes:** ") + others.map((o) => `${o.tf.toUpperCase()} **${o.verdict!.action}**${o.verdict!.levels ? ` (SL ${fmtPrice(o.verdict!.levels.stop)})` : ""}`).join(" · "));
  out.push(T(hi, `**News:** ${news.bias} (${news.count} ${news.count === 1 ? "story" : "stories"})`, `**News:** ${news.bias} (${news.count} khabrein)`) + (news.top[0] ? ` — _${news.top[0]}_` : ""));
  // 5. risk line
  out.push(`\n_${L ? v.invalidation : v.watch && v.watch.dir ? T(hi, "Patience is a position — set an alert at the trigger level above.", "Sabr bhi ek position hai — upar diye trigger level pe alert laga do.") : T(hi, "Patience is a position — no trend, no trade.", "Sabr bhi ek position hai — trend nahi, to trade nahi.")}_`);
  // speech: 2–3 short sentences
  const speech = v.action === "WAIT"
    ? T(hi, `${a.symbol}: no trade right now. ${v.watch && v.watch.dir ? `It becomes a ${v.watch.dir === 1 ? "long" : "short"} only if a ${v.watch.tf} candle closes ${v.watch.dir === 1 ? "above" : "below"} ${fmtPrice(v.watch.level)}.` : (v.read?.votes[0]?.dir ? `The daily trend is ${v.read.votes[0].dir === 1 ? "up" : "down"}, but no tested trigger has fired yet, so wait.` : "The daily trend is mixed, so wait.")}`, `${a.symbol} पर अभी कोई ट्रेड नहीं है। ${v.watch && v.watch.dir ? `${v.watch.tf} कैंडल ${fmtPrice(v.watch.level)} के ${v.watch.dir === 1 ? "ऊपर" : "नीचे"} क्लोज़ हो, तब ${v.watch.dir === 1 ? "लॉन्ग" : "शॉर्ट"} बनेगा।` : (v.read?.votes[0]?.dir ? `डेली ट्रेंड ${v.read.votes[0].dir === 1 ? "ऊपर" : "नीचे"} है, पर अभी कोई टेस्टेड ट्रिगर नहीं बना, इसलिए इंतज़ार कीजिए।` : "डेली ट्रेंड मिक्स है, इसलिए इंतज़ार कीजिए।")}`)
    : T(hi, `${a.symbol} ${v.action.toLowerCase()} setup is live — ${v.strength?.label ?? "valid setup"}. Entry near ${fmtPrice(L!.entry)}, stop loss ${fmtPrice(L!.stop)}, first target ${fmtPrice(L!.tp1)}. Book half at the first target and move the stop to entry.`, `${a.symbol} पर ${v.action === "LONG" ? "लॉन्ग" : "शॉर्ट"} सेटअप लाइव है — ${v.strength?.tier === "strong" ? "स्ट्रॉन्ग सेटअप" : "गुड सेटअप"}। एंट्री ${fmtPrice(L!.entry)} के पास, स्टॉप लॉस ${fmtPrice(L!.stop)}, पहला टारगेट ${fmtPrice(L!.tp1)}। पहले टारगेट पर आधा बुक कीजिए और स्टॉप एंट्री पर ले आइए।`);
  return { text: out.join("\n"), speech };
}

/** deeepr-style analysis blocks — every number computed live by the engine, nothing invented */
function sectionsOf(a: Analysis, d: Derivatives | null, hi: boolean): ChatSection[] {
  const v = a.verdict!, I = v.indicators, px = v.price, r = v.read, L = v.levels;
  const tfl = a.tf.toUpperCase();
  const pos = (x: number, n: string) => `${px > x ? T(hi, "above", "upar") : T(hi, "below", "neeche")} ${n} ${fmtPrice(x)}`;
  const stack = px > I.ema20 && I.ema20 > I.ema50 && I.ema50 > I.ema200 ? 1 : px < I.ema20 && I.ema20 < I.ema50 && I.ema50 < I.ema200 ? -1 : 0;
  const dd = r?.votes[0]?.dir ?? 0;
  const out: ChatSection[] = [];
  out.push({ title: T(hi, "Market structure", "Market structure"), tone: stack === 1 ? "bull" : stack === -1 ? "bear" : "neutral", text: `${v.regime.charAt(0).toUpperCase() + v.regime.slice(1)} (${tfl}). $${fmtPrice(px)} ${pos(I.ema20, "EMA20")}, ${pos(I.ema50, "EMA50")}, ${pos(I.ema200, "EMA200")}${stack === 1 ? T(hi, " — bullish EMA stack", " — bullish EMA stack") : stack === -1 ? T(hi, " — bearish EMA stack", " — bearish EMA stack") : ""}. ADX ${I.adx.toFixed(1)} = ${I.adx >= 25 ? T(hi, "trending", "trend strong") : I.adx >= 20 ? T(hi, "weak trend", "trend weak") : T(hi, "ranging", "range")}. ${T(hi, "Daily trend", "Daily trend")} ${dd === 1 ? T(hi, "up", "up") : dd === -1 ? T(hi, "down", "down") : T(hi, "mixed", "mixed")}.` });
  const mom = r?.votes.find((x) => x.name === "Momentum");
  out.push({ title: "Momentum", tone: I.macdHist > 0 && I.rsi > 50 ? "bull" : I.macdHist < 0 && I.rsi < 50 ? "bear" : "neutral", text: `RSI ${I.rsi.toFixed(1)} ${I.rsi >= 70 ? T(hi, "overbought", "overbought") : I.rsi <= 30 ? T(hi, "oversold", "oversold") : I.rsi >= 55 ? T(hi, "bullish side", "bullish side") : I.rsi <= 45 ? T(hi, "bearish side", "bearish side") : T(hi, "neutral", "neutral")}. MACD ${I.macdHist >= 0 ? T(hi, "positive", "positive") : T(hi, "negative", "negative")} (hist ${I.macdHist.toPrecision(3)}). ${mom ? `${mom.note}.` : ""} VWAP ${fmtPrice(I.vwap)} — ${px > I.vwap ? T(hi, "buyers in control", "buyers control me") : T(hi, "sellers in control", "sellers control me")}.` });
  if (d) {
    const f = d.funding != null ? d.funding * 100 : null;
    const parts = [
      f != null ? `Funding ${f.toFixed(4)}% ${f > 0.03 ? T(hi, "= crowded longs (squeeze-down risk)", "= longs crowded (neeche squeeze risk)") : f < -0.005 ? T(hi, "= shorts crowded (short-squeeze fuel)", "= shorts crowded (short squeeze ho sakta)") : T(hi, "= benign", "= normal")}` : "",
      d.oiChange24h != null ? `OI ${d.oiChange24h >= 0 ? "+" : ""}${d.oiChange24h.toFixed(2)}% 24h ${d.oiChange24h > 3 ? T(hi, "= new positions opening", "= naye positions khul rahe") : d.oiChange24h < -3 ? T(hi, "= deleveraging", "= deleveraging") : T(hi, "= steady", "= steady")}` : "",
      d.longShort != null ? `L/S ${d.longShort.toFixed(2)}` : "",
      d.takerBuySell != null ? `Taker buy/sell ${d.takerBuySell.toFixed(2)} ${d.takerBuySell > 1.05 ? T(hi, "(aggressive buyers)", "(buyers aggressive)") : d.takerBuySell < 0.95 ? T(hi, "(aggressive sellers)", "(sellers aggressive)") : ""}` : "",
    ].filter(Boolean);
    const tone = (d.takerBuySell ?? 1) > 1.05 && (d.funding ?? 0) < 0.0003 ? "bull" : (d.takerBuySell ?? 1) < 0.95 ? "bear" : "neutral";
    out.push({ title: T(hi, "Derivatives", "Derivatives"), tone, text: parts.join(" · ") + (d.source === "demo" ? T(hi, " (futures data unavailable — sample)", " (futures data nahi mila — sample)") : "") });
  }
  const R = v.resistance.filter((x) => x > px).slice(0, 3), S = v.support.filter((x) => x < px).slice(0, 3);
  out.push({ title: T(hi, "Levels", "Levels"), tone: "info", text: `${T(hi, "Resistance", "Resistance")}: ${R.map(fmtPrice).join(" → ") || "—"}. ${T(hi, "Support", "Support")}: ${S.map(fmtPrice).join(" → ") || "—"}. ATR ${fmtPrice(v.atr)} ≈ ${v.atrPct.toFixed(2)}% ${T(hi, "per candle", "per candle")}${r ? ` · ${T(hi, "range", "range")} ${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)}` : ""}.` });
  if (L) out.push({ title: T(hi, "Trade plan", "Trade plan"), tone: v.action === "LONG" ? "bull" : "bear", text: `${v.action} ${v.setup?.name ?? ""}: entry ${fmtPrice(Math.min(...L.entryZone))}–${fmtPrice(Math.max(...L.entryZone))}, SL ${fmtPrice(L.stop)}, TP1 ${fmtPrice(L.tp1)} (${T(hi, "book 50%, SL → entry", "50% book, SL entry pe")}), TP2 ${fmtPrice(L.tp2)}.` });
  else {
    const w = v.watch;
    out.push({ title: T(hi, "Trade plan", "Trade plan"), tone: "neutral", text: `${w && w.dir ? T(hi, `Validated trigger: ${w.dir === 1 ? "LONG" : "SHORT"} on a ${w.tf} close ${w.dir === 1 ? "above" : "below"} ${fmtPrice(w.level)} (${w.distAtr.toFixed(1)} ATR away).`, `Validated trigger: ${w.tf} close ${fmtPrice(w.level)} ke ${w.dir === 1 ? "upar → LONG" : "neeche → SHORT"} (${w.distAtr.toFixed(1)} ATR door).`) : T(hi, "No validated trigger while the daily trend is mixed.", "Daily trend mixed — abhi koi validated trigger nahi.")} ${r ? `${T(hi, "Scalp", "Scalp")}: ${r.plan.text}` : ""}` });
  }
  const w = v.watch;
  const verdict = v.action !== "WAIT"
    ? `${v.action} — ${v.strength?.label ?? ""} (${Math.round((v.strength?.hit ?? 0) * 100)}% ${T(hi, "hit TP1 in", "ne TP1 hit kiya")} ${v.strength?.n} ${T(hi, "tests", "tests me")}) · entry ${fmtPrice(L!.entry)}, SL ${fmtPrice(L!.stop)}, TP1 ${fmtPrice(L!.tp1)}`
    : `WAIT — ${r?.lean ? `${r.label.toLowerCase()} (${r.agree}/5)` : T(hi, "no clean edge mid-range", "mid-range me koi clean edge nahi")}. ${w && w.dir ? T(hi, `${w.dir === 1 ? "Long" : "Short"} only on a ${w.tf} close ${w.dir === 1 ? "above" : "below"} ${fmtPrice(w.level)}`, `${w.dir === 1 ? "Long" : "Short"} sirf ${w.tf} close ${fmtPrice(w.level)} ke ${w.dir === 1 ? "upar" : "neeche"}`) : r ? T(hi, `Long > ${fmtPrice(r.rangeHi)} reclaim, short < ${fmtPrice(r.rangeLo)} break`, `Long > ${fmtPrice(r.rangeHi)}, short < ${fmtPrice(r.rangeLo)} break pe`) : ""}.`;
  out.push({ title: "Verdict", tone: v.action === "LONG" ? "bull" : v.action === "SHORT" ? "bear" : "neutral", text: verdict });
  return out;
}

const HOWFAR = /\b(kitna|kitni|kitne|how (far|much|high|low)|targets?|outlook|forecast|predict\w*|prediction|jayega|jaega|jaayega|jaaega|jaye?ga|girega|gire?ga|badhega|chadhega|next (move|24 ?h|day|week)|upside|downside|expected move|kaha tak|kahan tak)\b/;
const NEWSQ = /\b(news|why|pump|dump|khabar|kyu|kyon|headlines?|happening|impact|asar)\b/;

/** median high–low range of the last `n` closed daily candles, as a fraction of price */
function dayRange(a: Analysis) {
  const d = (a.day ?? (a.tf === "1d" ? a.candles : null))?.slice(-121, -1);
  if (!d || d.length < 20) return null;
  const r = d.map((k) => (k.high - k.low) / k.close).sort((x, y) => x - y);
  return r[Math.floor(r.length / 2)];
}

/** Compact, machine-readable facts for the LLM so it can answer ANY question about the coin */
function factsOf(a: Analysis, n?: { bias: string; score: number; count: number; top: string[] }) {
  const v = a.verdict!, r = v.read, dr = dayRange(a);
  return [
    `[${a.symbol} ${a.tf.toUpperCase()}] price ${fmtPrice(v.price)} · verdict ${v.action}${v.strength && v.action !== "WAIT" ? ` (${v.strength.label}, ${Math.round(v.strength.hit * 100)}% hit TP1 in ${v.strength.n} tests)` : ""}`,
    v.levels ? `plan: entry ${fmtPrice(v.levels.entry)} stop ${fmtPrice(v.levels.stop)} TP1 ${fmtPrice(v.levels.tp1)} TP2 ${fmtPrice(v.levels.tp2)}` : v.watch && v.watch.dir ? `validated trigger: ${v.watch.dir === 1 ? "LONG" : "SHORT"} on a ${v.watch.tf} close ${v.watch.dir === 1 ? "above" : "below"} ${fmtPrice(v.watch.level)} (${v.watch.distAtr.toFixed(1)} ATR away)` : "daily trend mixed → no validated trend trade either side",
    r ? `market read: ${r.label}${r.lean ? ` (${r.agree}/5 agree)` : ""} — ${r.votes.map((x) => `${x.name} ${x.dir === 1 ? "up" : x.dir === -1 ? "down" : "flat"}`).join(", ")}; range(48 bars) ${fmtPrice(r.rangeLo)}–${fmtPrice(r.rangeHi)}; VWAP ${fmtPrice(r.vwap)}; RSI ${r.rsi.toFixed(0)}; typical next-${r.move.bars}-candle range ${r.move.pct.toFixed(2)}%; lean tested hit ${Math.round((r.hit ?? 0.5) * 100)}% (context only)` : "",
    dr ? `typical daily range ${(dr * 100).toFixed(1)}% (median of 120 days)` : "",
    `support ${v.support.slice(0, 3).map(fmtPrice).join(", ") || "—"} · resistance ${v.resistance.slice(0, 3).map(fmtPrice).join(", ") || "—"}`,
    n ? `news: ${n.bias} (${n.count} stories, score ${n.score.toFixed(2)})${n.top.length ? " — " + n.top.join(" | ") : ""}` : "",
  ].filter(Boolean).join("\n");
}

/** "How far will BTC go?" / "news ke hisaab se kitna long/short?" → direction + expected range + targets, per coin */
function outlook(a: Analysis, n: { bias: string; score: number; count: number; top: string[] }, ch24: number | undefined, hi: boolean) {
  const v = a.verdict!, r = v.read, px = v.price, dr = dayRange(a) ?? (r ? (r.move.pct / 100) * 2 : 0.04);
  const dd = r?.votes[0]?.dir ?? 0;
  const ns = n.score > 0.12 ? 1 : n.score < -0.12 ? -1 : 0;
  const lean = r?.lean ?? 0;
  const sc = ns + lean + dd + (v.action === "LONG" ? 2 : v.action === "SHORT" ? -2 : 0);
  const side = sc >= 2 ? 1 : sc <= -2 ? -1 : 0;
  const half = (dr / 2) * px;
  const res = v.resistance.filter((x) => x > px && x < px + 3 * half).sort((x, y) => x - y);
  const sup = v.support.filter((x) => x < px && x > px - 3 * half).sort((x, y) => y - x);
  const up1 = res[0] ?? px + half, up2 = res[1] ?? px + 2 * half, dn1 = sup[0] ?? px - half, dn2 = sup[1] ?? px - 2 * half;
  const p = (x: number) => fmtPct(((x - px) / px) * 100);
  const head = side === 1 ? T(hi, `**${a.symbol}: leaning LONG for the next ~24h**`, `**${a.symbol}: agle ~24 ghante LONG ki taraf jhukav**`) : side === -1 ? T(hi, `**${a.symbol}: leaning SHORT for the next ~24h**`, `**${a.symbol}: agle ~24 ghante SHORT ki taraf jhukav**`) : T(hi, `**${a.symbol}: no clear side — range-bound**`, `**${a.symbol}: koi clear side nahi — range me**`);
  const agree = [ns ? `news ${ns === 1 ? "bullish" : "bearish"}` : "news neutral", lean ? `chart lean ${lean === 1 ? "up" : "down"}` : "chart flat", dd ? `daily trend ${dd === 1 ? "up" : "down"}` : "daily trend mixed"].join(" · ");
  const lines = [
    `${head} (${agree})`,
    `- ${T(hi, "Price", "Price")} **$${fmtPrice(px)}**${ch24 != null ? ` (${fmtPct(ch24)} 24h)` : ""} · ${T(hi, "a normal day moves", "normal din me move")} **±${((dr / 2) * 100).toFixed(1)}%** (${T(hi, "high-to-low", "high-low")} ${(dr * 100).toFixed(1)}%)`,
    side >= 0 ? `- ${T(hi, "Upside", "Upar")}: **${fmtPrice(up1)}** (${p(up1)})${T(hi, ", stretch", ", stretch")} **${fmtPrice(up2)}** (${p(up2)})` : "",
    side <= 0 ? `- ${T(hi, "Downside", "Neeche")}: **${fmtPrice(dn1)}** (${p(dn1)})${T(hi, ", stretch", ", stretch")} **${fmtPrice(dn2)}** (${p(dn2)})` : "",
    side === 1 ? `- ${T(hi, "Risk if wrong", "Galat hua to")}: ${T(hi, "below", "neeche")} **${fmtPrice(dn1)}** (${p(dn1)})` : side === -1 ? `- ${T(hi, "Risk if wrong", "Galat hua to")}: ${T(hi, "above", "upar")} **${fmtPrice(up1)}** (${p(up1)})` : "",
    `- **News:** ${n.bias} (${n.count})${n.top[0] ? ` — _${n.top[0]}_` : ""}`,
    v.levels ? `- **${T(hi, "Validated trade", "Validated trade")}:** ${v.action} ${v.strength?.label ?? ""} · entry ${fmtPrice(v.levels.entry)} · SL ${fmtPrice(v.levels.stop)} · TP1 ${fmtPrice(v.levels.tp1)}` : v.watch && v.watch.dir ? `- **${T(hi, "Validated trade", "Validated trade")}:** ${T(hi, "none yet — it becomes", "abhi nahi — banega")} ${v.watch.dir === 1 ? "LONG" : "SHORT"} ${T(hi, "on a", "jab")} ${v.watch.tf} ${T(hi, "close", "close")} ${v.watch.dir === 1 ? T(hi, "above", "upar") : T(hi, "below", "neeche")} **${fmtPrice(v.watch.level)}**` : `- **${T(hi, "Validated trade", "Validated trade")}:** ${T(hi, "none — daily trend mixed", "nahi — daily trend mixed")}`,
  ].filter(Boolean);
  const speech = side === 0
    ? T(hi, `${a.symbol} has no clear side right now. A normal day moves about ${((dr / 2) * 100).toFixed(1)} percent. Range ${fmtPrice(dn1)} to ${fmtPrice(up1)}.`, `${a.symbol} में अभी कोई साफ़ दिशा नहीं है। नॉर्मल दिन में लगभग ${((dr / 2) * 100).toFixed(1)} प्रतिशत मूव होता है। रेंज ${fmtPrice(dn1)} से ${fmtPrice(up1)}।`)
    : T(hi, `${a.symbol} leans ${side === 1 ? "long" : "short"} for the next day. ${side === 1 ? `Upside toward ${fmtPrice(up1)}, stretch ${fmtPrice(up2)}` : `Downside toward ${fmtPrice(dn1)}, stretch ${fmtPrice(dn2)}`}. That's a lean, not a signal.`, `${a.symbol} अगले एक दिन ${side === 1 ? "लॉन्ग" : "शॉर्ट"} की तरफ़ झुका है। ${side === 1 ? `ऊपर ${fmtPrice(up1)} तक, ज़्यादा से ज़्यादा ${fmtPrice(up2)}` : `नीचे ${fmtPrice(dn1)} तक, ज़्यादा से ज़्यादा ${fmtPrice(dn2)}`}। ये झुकाव है, पक्का सिग्नल नहीं।`);
  return { text: lines.join("\n"), speech, side };
}

export interface CopilotMemory { coins: string[]; tf: Timeframe | null }

export async function answer(question: string, opts: { defaultTf: Timeframe; balance: number; riskPct: number; memory?: CopilotMemory; lang?: Lang; risk?: RiskCfg }): Promise<CopilotAnswer & { memory: CopilotMemory }> {
  const raw0 = question.trim();
  const hi = wantHindi(opts.lang ?? "auto", raw0);
  const raw = normalizeHindi(raw0);
  const q = raw.toLowerCase();
  const tfAsked = detectTf(q);
  let coins = await detectCoins(raw);
  const followUp = !coins.length && opts.memory?.coins.length && (tfAsked || /\b(and|aur|what about|same|it|isko|iska|uska|that|ye|yeh|this)\b/.test(q)) && !/\b(best|top|market|news of|explain|what is)\b/.test(q);
  if (followUp) coins = opts.memory!.coins.slice(0, 2);
  if (!coins.length && HOWFAR.test(q)) coins = ["BTC", "ETH"];
  // trades are called on 30m → 1D; 5m / 15m borrow the nearest 1H / 4H setup
  const tf = tfAsked ?? (followUp && opts.memory?.tf ? opts.memory.tf : opts.defaultTf);
  const memory: CopilotMemory = { coins: coins.length ? coins : opts.memory?.coins ?? [], tf };
  const cards: CopilotCard[] = [];
  const done = (text: string, speech: string, suggestions: string[], extra: Partial<CopilotAnswer> = {}) => ({ memory, text, facts: text, cards, suggestions, speech, hi, ...extra });

  // 0. small talk — be friendly, then steer to what CoinLens can do
  if (!coins.length && (/^(hi+|hello|hey|namaste|namaskar|yo|hola|gm|good (morning|afternoon|evening|night))\b/.test(q) || /\b(kaise ho|kaisa hai tu|how are you|who are you|tum kaun|aap kaun|kya kar sakte|what can you do|thank|thanks|thx|shukriya|dhanyavad|dhanyawad)\b/.test(q))) {
    const thanks = /thank|thx|shukriya|dhanyavad|dhanyawad/.test(q);
    const text = thanks
      ? T(hi, "Anytime! 🙌 Ask me about any coin whenever you want — I'll run the engine live.", "Koi baat nahi! 🙌 Jab bhi chaho kisi bhi coin ke baare me poochho — main engine live chala ke bataunga.")
      : T(hi, "Hey! 👋 I'm the CoinLens copilot. I read live charts, news and the market for any Binance coin and tell you straight: is there a trade, where to enter, where the stop goes, and when to stay out.\n\nTry: **\"Should I long SOL?\"**, **\"Where can I short ETH?\"**, **\"Any live setups right now?\"** or **\"How is the market today?\"**", "Namaste! 👋 Main CoinLens copilot hoon. Kisi bhi Binance coin ka live chart, news aur market padh ke seedha bataunga: trade hai ya nahi, entry kahan, stop-loss kahan, aur kab door rehna hai.\n\nPoochho: **\"SOL long karu?\"**, **\"ETH kahan short karu?\"**, **\"Abhi koi live setup hai?\"** ya **\"Aaj market kaisa hai?\"**");
    const speech = thanks ? T(hi, "Anytime! Ask me about any coin.", "कोई बात नहीं! किसी भी कॉइन के बारे में पूछिए।") : T(hi, "Hi! I'm the CoinLens copilot. Ask me about any coin, live setups or the market.", "नमस्ते! मैं कॉइनलेंस कोपायलट हूँ। किसी भी कॉइन, लाइव सेटअप या मार्केट के बारे में पूछिए।");
    return done(text, speech, hi ? ["SOL long karu?", "Abhi koi live setup hai?", "Aaj market kaisa hai?"] : ["Should I long SOL?", "Any live setups right now?", "How is the market today?"]);
  }

  // 1. glossary
  if (/\b(what is|what's|explain|meaning|matlab|kya hota|kya hai|samjhao|define)\b/.test(q) && !coins.length) {
    const g = GLOSSARY.find(([re]) => re.test(q));
    if (g) return done(g[1], g[1].replace(/\*\*/g, "").split(". ").slice(0, 2).join(". "), hi ? ["BTC ka 4H setup dikhao", "Aaj market kaisa hai?"] : ["Show me a BTC setup on 4H", "How is the market today?"]);
  }

  // 2. market / news overview → news verdict card + pulse
  if (!coins.length && /\b(market|sentiment|fear|greed|overall|mood|crypto today|aaj|bazaar|news|khabar)\b/.test(q) && !/\b(best|top|which|kaunsa|konsa)\b/.test(q)) {
    const [fng, glob, macro, news, t] = await Promise.all([getFearGreed(), getGlobal(), getMacro(), getNews(), getTickers()]);
    const vols = Object.fromEntries(Object.values(t).map((x) => [x.symbol, Math.max(1.5, ((x.high24h - x.low24h) / (x.price || 1)) * 100)]));
    const nv = buildNewsVerdict(news.items, vols, { change24h: glob.marketCapChange24h });
    const movers = Object.values(t).sort((a, b) => b.change24h - a.change24h);
    const text = [
      T(hi, `**Market verdict: ${nv.bias}** (${nv.confidence}% confidence)`, `**Market verdict: ${nv.bias}** (${nv.confidence}% confidence)`),
      `- ${T(hi, "Total cap", "Total cap")} **$${(glob.totalMarketCap / 1e12).toFixed(2)}T** (${fmtPct(glob.marketCapChange24h)} 24h) · BTC dom **${glob.btcDominance.toFixed(1)}%** · Fear & Greed **${fng.value} (${fng.label})**`,
      `- ${T(hi, "Breadth", "Breadth")}: **${Math.round((macro.breadth ?? 0) * 100)}%** ${T(hi, "of coins green", "coins green hain")} · ${T(hi, "gainers", "gainers")}: ${movers.slice(0, 3).map((m) => `${m.symbol} ${fmtPct(m.change24h)}`).join(", ")} · ${T(hi, "laggards", "laggards")}: ${movers.slice(-3).reverse().map((m) => `${m.symbol} ${fmtPct(m.change24h)}`).join(", ")}`,
      T(hi, `\n**Why ${nv.bias.toLowerCase()}:**`, `\n**${nv.bias.toLowerCase()} kyun:**`),
      ...nv.why.map((w) => `- ${w}`),
      ...(nv.check ? [`- ${nv.check.text}`] : []),
      T(hi, "\n**Top stories:**", "\n**Top khabrein:**"),
      ...nv.drivers.slice(0, 3).map((d) => `- ${d.icon} ${d.title} _(${d.source})_ → ${d.dir === 1 ? "bullish" : d.dir === -1 ? "bearish" : "neutral"}: ${d.why}`),
      "",
      ...nv.playbook.map((p) => `- ${p}`),
      ...nv.risks.slice(0, 1).map((r) => `- ⚠️ ${r}`),
    ].join("\n");
    const speech = T(hi, `Market news verdict is ${nv.bias.toLowerCase()}, ${nv.confidence} percent confidence. Fear and greed is at ${fng.value}. ${nv.playbook[0]}`, `मार्केट का न्यूज़ वर्डिक्ट ${nv.bias === "BULLISH" ? "बुलिश" : nv.bias === "BEARISH" ? "बेयरिश" : "न्यूट्रल"} है, ${nv.confidence} प्रतिशत कॉन्फिडेंस। फियर एंड ग्रीड ${fng.value} पर है।`);
    return done(text, speech, hi ? ["Abhi best setup kaunsa hai?", "BTC 4H setup", "ETH ki news"] : ["Any live setups right now?", "BTC 4H setup", "ETH news"], { news: nv });
  }

  // 3. best / top → live trend setups + closest triggers (rare, valuable trades only)
  if (!coins.length && /\b(best|top|strongest|which coin|kaunsa|konsa|kon sa|opportunit|signals?|setups?|what to (buy|trade)|kya kharid|trade de)\b/.test(q)) {
    const wantShort = SELL.test(q) && !BUY.test(q);
    const scanTfs: Timeframe[] = tfAsked && !["5m", "15m"].includes(tfAsked) ? [tfAsked] : tfAsked ? ["1h", "4h"] : ["1h", "2h", "4h", "1d"];
    const scanTf = scanTfs.length === 1 ? scanTfs[0] : scanTfs.join("/");
    const all: Analysis[] = [];
    for (const stf of scanTfs) await scan(ALL_SYMBOLS.slice(0, 30), stf, (a) => all.push(a));
    // one row per coin: its live setup on the best timeframe, else its nearest trigger
    const bySym = new Map<string, Analysis>();
    for (const a of all) { const cur = bySym.get(a.symbol); const liveA = a.verdict && a.verdict.action !== "WAIT"; if (!cur || (liveA && (cur.verdict?.action === "WAIT" || (a.verdict!.strength?.avgR ?? 0) > (cur.verdict!.strength?.avgR ?? 0))) || (!liveA && cur.verdict?.action === "WAIT" && (a.verdict?.watch?.distAtr ?? 99) < (cur.verdict?.watch?.distAtr ?? 99))) bySym.set(a.symbol, a); }
    const res = [...bySym.values()];
    const live = res.filter((a) => a.verdict && a.verdict.action !== "WAIT" && (!wantShort || a.verdict.action === "SHORT") && (wantShort || !BUY.test(q) || a.verdict.action === "LONG")).sort((a, b) => (b.verdict!.strength?.avgR ?? 0) - (a.verdict!.strength?.avgR ?? 0)).slice(0, 5);
    const near = res.filter((a) => a.verdict?.action === "WAIT" && a.verdict.watch && a.verdict.watch.dir !== 0 && (!wantShort || a.verdict.watch.dir === -1)).sort((a, b) => a.verdict!.watch!.distAtr - b.verdict!.watch!.distAtr).slice(0, 5);
    live.forEach((a) => { const c = card(a); if (c) cards.push(c); });
    const lines = [
      live.length
        ? T(hi, `**${live.length} live ${scanTf.toUpperCase()} setup${live.length > 1 ? "s" : ""}** out of ${res.length} coins scanned:`, `**${res.length} coins scan kiye — ${live.length} live ${scanTf.toUpperCase()} setup${live.length > 1 ? "s" : ""}:**`)
        : T(hi, `**No live ${scanTf.toUpperCase()} setup right now** across ${res.length} coins. CoinLens only calls trend breakouts that held up in testing — forcing a trade would be a guess.`, `**Abhi ${res.length} coins me koi live ${scanTf.toUpperCase()} setup nahi hai.** CoinLens sirf tested trend breakouts deta hai — zabardasti trade lena guess hoga.`),
      ...live.map((a, i) => `\n**${i + 1}. ${a.symbol} ${a.verdict!.action} · ${a.tf.toUpperCase()}** · ${a.verdict!.strength?.label ?? ""} · entry ~$${fmtPrice(a.verdict!.levels!.entry)} · SL $${fmtPrice(a.verdict!.levels!.stop)} · TP1 $${fmtPrice(a.verdict!.levels!.tp1)} · TP2 $${fmtPrice(a.verdict!.levels!.tp2)}`),
      near.length ? T(hi, "\n**Closest to triggering (set alerts here):**", "\n**Trigger ke sabse paas (yahan alert laga do):**") : "",
      ...near.map((a) => `- **${a.symbol}** (${a.tf.toUpperCase()}) → ${a.verdict!.watch!.dir === 1 ? "LONG" : "SHORT"} ${T(hi, "on a close", "agar close")} ${a.verdict!.watch!.dir === 1 ? T(hi, "above", "upar") : T(hi, "below", "neeche")} **${fmtPrice(a.verdict!.watch!.level)}** (${a.verdict!.watch!.distAtr.toFixed(1)} ATR ${T(hi, "away", "door")})`),
    ].filter(Boolean);
    const speech = live.length
      ? T(hi, `${live.length} live setups. Best is ${live[0].symbol} ${live[0].verdict!.action.toLowerCase()}, ${live[0].verdict!.strength?.label ?? ""}.`, `${live.length} लाइव सेटअप हैं। सबसे अच्छा ${live[0].symbol} ${live[0].verdict!.action === "LONG" ? "लॉन्ग" : "शॉर्ट"}।`)
      : T(hi, `No live setups right now. ${near[0] ? `Closest is ${near[0].symbol}, watch ${fmtPrice(near[0].verdict!.watch!.level)}.` : ""}`, `अभी कोई लाइव सेटअप नहीं है। ${near[0] ? `सबसे पास ${near[0].symbol} है, ${fmtPrice(near[0].verdict!.watch!.level)} पर नज़र रखिए।` : ""}`);
    return done(lines.join("\n"), speech, live.length ? live.map((a) => (hi ? `${a.symbol} ka pura plan` : `Explain the ${a.symbol} setup`)).slice(0, 2) : near.slice(0, 2).map((a) => `${a.symbol} ${a.tf}`));
  }

  // 4. coin-specific → one complete answer
  if (coins.length) {
    const mainTfs = coins.length > 1 ? [tf] : [tf];
    const otherTfs: Timeframe[] = (["1h", "2h", "4h", "6h", "12h", "1d"] as Timeframe[]).filter((x) => x !== tf);
    const [analyses, others, news, derivs] = await Promise.all([
      Promise.all(coins.flatMap((s) => mainTfs.map((t) => runAnalysis(s, t)))),
      coins.length === 1 ? Promise.all(otherTfs.map((t) => runAnalysis(coins[0], t, { light: true }).catch(() => null))) : Promise.resolve([]),
      getNews().catch(() => ({ items: [], source: "demo" as const })),
      Promise.all(coins.map((s) => getDerivatives(s).catch(() => null))),
    ]);
    const derivOf = (sym: string) => derivs[coins.indexOf(sym)] ?? null;
    const ok = analyses.filter((a) => a.verdict);
    if (!ok.length) return done(T(hi, `I couldn't load enough candles for ${coins.join(", ")}. Check the symbol trades against USDT on Binance.`, `${coins.join(", ")} ke liye candles load nahi hue. Check karo ki ye Binance pe USDT pair hai.`), "", []);
    const newsOf = (sym: string) => { const p = predictFor(sym, news.items); return { bias: p.bias, score: p.score, count: p.count, top: news.items.filter((n) => n.coins.includes(sym)).slice(0, 2).map((n) => n.title) }; };
    const oth = (others as (Analysis | null)[]).filter((x): x is Analysis => !!x && !!x.verdict);

    // news / "how far" question → outlook per coin (news impact + chart lean + expected range + targets)
    if (NEWSQ.test(q) || HOWFAR.test(q)) {
      const t = await getTickers().catch(() => ({} as Record<string, any>));
      const outs = ok.map((a) => ({ a, n: newsOf(a.symbol), o: outlook(a, newsOf(a.symbol), t[a.symbol]?.change24h, hi) }));
      outs.forEach(({ a, n }) => { const c = card(a, { newsBias: n.bias }); if (c) cards.push(c); });
      const nvq = buildNewsVerdict(news.items, {});
      const text = [
        ...outs.map((x) => x.o.text),
        T(hi, `**Overall crypto news today is ${nvq.bias.toLowerCase()} — why:**`, `**Aaj poore crypto market ki news ${nvq.bias.toLowerCase()} hai — kyun:**`) + "\n" + nvq.why.slice(0, 3).map((w) => `- ${w}`).join("\n") + (nvq.check ? `\n- ${nvq.check.text}` : ""),
        T(hi, `\n_Honest note: a lean like this pointed the right way ~${Math.round(((ok[0].verdict!.read?.hit ?? 0.5)) * 100)}% of the time in testing, so size small and use the stop. Only the Strong / Good setups have a tested edge._`, `\n_Sach bataun: aisa jhukav testing me ~${Math.round(((ok[0].verdict!.read?.hit ?? 0.5)) * 100)}% baar sahi nikla — isliye size chhota rakho aur SL zaroor lagao. Tested edge sirf Strong / Good setups me hai._`),
      ].join("\n\n");
      const nv = buildNewsVerdict(news.items, {});
      const facts = text + "\n\nRAW FACTS:\n" + outs.map(({ a, n }) => factsOf(a, n) + "\n" + sectionsOf(a, derivOf(a.symbol), hi).map((x) => `${x.title}: ${x.text}`).join("\n")).join("\n\n")
        + `\n\nMARKET NEWS: ${nv.bias} (${nv.confidence}%) — why: ${nv.why.join(" | ")}${nv.check ? " | " + nv.check.text : ""}\ntop stories: ${nv.drivers.slice(0, 5).map((x) => `${x.title} [${x.cat} → ${x.dir === 1 ? "bullish" : x.dir === -1 ? "bearish" : "neutral"}: ${x.why}]`).join(" || ")}`;
      return { sections: ok.length === 1 ? sectionsOf(ok[0], derivOf(ok[0].symbol), hi) : undefined, ...done(text, outs.map((x) => x.o.speech).join(" "), hi ? [`${ok[0].symbol} ka setup`, "Aaj market kaisa hai?"] : [`${ok[0].symbol} setup`, "How is the market today?"]), facts };
    }

    // sizing with a custom amount
    const amt = q.match(/(\d[\d,]*(?:\.\d+)?)\s*(usdt|usd|\$|dollars?|rs|inr|rupees?)/);
    const balance = amt ? parseFloat(amt[1].replace(/,/g, "")) : opts.balance;

    if (ok.length > 1) {
      ok.forEach((a) => { const c = card(a); if (c) cards.push(c); });
      const live = ok.filter((a) => a.verdict!.action !== "WAIT");
      const text = [T(hi, `Compared on **${tf.toUpperCase()}**:`, `**${tf.toUpperCase()}** pe comparison:`), ...ok.map((a) => `- **${a.symbol}**: ${a.verdict!.action}${a.verdict!.action !== "WAIT" && a.verdict!.strength ? ` · ${a.verdict!.strength.label}` : ""}${a.verdict!.watch && a.verdict!.action === "WAIT" && a.verdict!.watch.dir ? ` · ${T(hi, "trigger", "trigger")} ${fmtPrice(a.verdict!.watch.level)}` : ""}`), live.length ? T(hi, `\n**Tradeable now: ${live.map((a) => a.symbol).join(", ")}**`, `\n**Abhi tradeable: ${live.map((a) => a.symbol).join(", ")}**`) : T(hi, "\n**None is tradeable right now.**", "\n**Abhi koi bhi tradeable nahi hai.**")].join("\n");
      return { ...done(text, text.replace(/\*\*/g, "").split("\n").slice(0, 3).join(". "), ok.map((a) => `${a.symbol} news`)), facts: text + "\n\nRAW FACTS:\n" + ok.map((a) => factsOf(a, newsOf(a.symbol))).join("\n\n") };
    }

    const a = ok[0];
    const n = newsOf(a.symbol);
    const c = card(a, { mtf: oth.map((o) => ({ tf: o.tf, action: o.verdict!.action, confidence: o.verdict!.confidence })), newsBias: n.bias });
    if (c) cards.push(c);
    const { text, speech } = coinAnswer(a, oth, n, { balance, riskPct: opts.riskPct, hi, q, risk: amt && /rs|inr|rupee/.test(amt[2]) ? { ...opts.risk!, capitalInr: balance } : amt ? undefined : opts.risk });
    let record = "";
    try {
      const tr = trackRecord(a.candles.slice(0, -1), { htf: a.htf, mode: a.verdict!.mode, bars: 1000, tf: a.tf, day: a.day, h1: a.h1, h4: a.h4 });
      if (tr.signals >= 3) record = T(hi, `\n**This exact rule on ${a.symbol} (recent history, fees included):** ${tr.signals} trades · ${Math.round(tr.winRate * 100)}% reached TP1 · ${tr.avgR >= 0 ? "+" : ""}${tr.avgR.toFixed(2)}R avg`, `\n**Yahi rule ${a.symbol} pe (recent history, fees ke saath):** ${tr.signals} trades · ${Math.round(tr.winRate * 100)}% TP1 tak gaye · ${tr.avgR >= 0 ? "+" : ""}${tr.avgR.toFixed(2)}R avg`);
    } catch {}
    const secs = sectionsOf(a, derivOf(a.symbol), hi);
    const nvAll = buildNewsVerdict(news.items, {});
    const newsFacts = `market news verdict: ${nvAll.bias} (${nvAll.confidence}%) — why: ${nvAll.why.join(" | ")}${nvAll.check ? " | " + nvAll.check.text : ""}\ntop stories: ${nvAll.drivers.slice(0, 4).map((x) => `${x.title} [${x.cat} → ${x.dir === 1 ? "bullish" : x.dir === -1 ? "bearish" : "neutral"}: ${x.why}]`).join(" || ")}`;
    return { sections: secs, ...done(text + record, speech, hi ? [`${a.symbol} ki news`, "Abhi best setup kaunsa hai?", "Aaj market kaisa hai?"] : [`${a.symbol} news`, "Any live setups right now?", "How is the market today?"]), facts: text + record + "\n\nANALYSIS BLOCKS:\n" + secs.map((x) => `${x.title}: ${x.text}`).join("\n") + "\n\nRAW FACTS:\n" + factsOf(a, n) + (oth.length ? "\nother timeframes: " + oth.map((o) => `${o.tf} ${o.verdict!.action}${o.verdict!.levels ? ` (${o.verdict!.setup?.name})` : o.verdict!.watch?.dir ? ` (trigger ${fmtPrice(o.verdict!.watch.level)})` : ""}`).join(", ") : "") + "\n" + newsFacts };
  }

  // 5. glossary without explain keyword
  const g = GLOSSARY.find(([re]) => re.test(q));
  if (g) return done(g[1], g[1].replace(/\*\*/g, "").split(". ").slice(0, 2).join(". "), ["Show me a BTC setup on 4H"]);

  // 6. anything else → market snapshot as context (the LLM answers the actual question from it)
  const [t, fng] = await Promise.all([getTickers().catch(() => ({} as Record<string, any>)), getFearGreed().catch(() => null)]);
  const btc = t.BTC, eth = t.ETH;
  const snap = [btc && `BTC $${fmtPrice(btc.price)} (${fmtPct(btc.change24h)})`, eth && `ETH $${fmtPrice(eth.price)} (${fmtPct(eth.change24h)})`, fng && `Fear & Greed ${fng.value} (${fng.label})`].filter(Boolean).join(" · ");
  const text = T(hi,
    `I didn't catch a coin or a command in that, so here's where the market is: ${snap || "—"}.\n\nAsk me things like:\n- *Should I long SOL on 1H?*\n- *How far can BTC go today with this news?*\n- *Any live setups right now?*\n- *Position size for ETH with ₹10,000*`,
    `Isme koi coin ya command samajh nahi aaya — abhi market: ${snap || "—"}.\n\nAise poochho:\n- *SOL 1H pe long karu?*\n- *News ke hisaab se BTC aaj kitna jayega?*\n- *Abhi koi live setup hai?*\n- *₹10,000 se ETH ka position size*`);
  return { ...done(text, T(hi, "Ask me about any coin, live setups, or the market.", "किसी भी कॉइन, लाइव सेटअप या मार्केट के बारे में पूछिए।"), hi ? ["SOL long karu?", "BTC aaj kitna jayega?", "Aaj market kaisa hai?"] : ["Should I long SOL?", "How far can BTC go today?", "How is the market today?"]), facts: `No coin/intent matched — answer the user's question directly from your own knowledge. Market context: ${snap}` };
}

export const resolve = resolveCoin;
