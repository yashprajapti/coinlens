/**
 * Strategy lab: plain-English rules → structured strategy → bar-by-bar backtest.
 * "Buy when RSI crosses above 30 and price above EMA 200. Exit when RSI above 70. Stop loss 4%, take profit 8%"
 */
import type { Candle } from "./market";
import { adx, atr, bollinger, donchian, ema, macd, rsi, sma, stochRsi, supertrend } from "./indicators";
import { dailyFrom, swingSignals, type SwingTf } from "./swing";

export type Cond =
  | { k: "rsi"; op: "<" | ">" | "xa" | "xb"; v: number; p: number }
  | { k: "stoch"; op: "<" | ">" | "xa" | "xb"; v: number }
  | { k: "ma_ma"; ma: "ema" | "sma"; a: number; b: number; op: "xa" | "xb" | ">" | "<" }
  | { k: "px_ma"; ma: "ema" | "sma"; p: number; op: ">" | "<" | "xa" | "xb" }
  | { k: "macd"; op: "xa" | "xb" | ">" | "<"; ref: "signal" | "zero" }
  | { k: "bb"; band: "lower" | "upper"; op: "<" | ">" }
  | { k: "st"; dir: 1 | -1; flip: boolean }
  | { k: "vol"; mult: number }
  | { k: "brk"; p: number; side: "high" | "low" }
  | { k: "adx"; op: "<" | ">"; v: number }
  | { k: "ai"; dir: 1 | -1 };

export interface Rules {
  side: "long" | "short";
  entry: Cond[];
  exit: Cond[];
  slPct?: number;
  tpPct?: number;
  slAtr?: number;
  tpAtr?: number;
  tpR?: number;
  trailPct?: number;
  maxBars?: number;
}
export interface Parsed { rules: Rules; understood: string[]; ignored: string[] }

const OPS: [RegExp, "<" | ">" | "xa" | "xb"][] = [
  [/cross(?:es|ed)?\s*(?:above|over|up)/, "xa"],
  [/cross(?:es|ed)?\s*(?:below|under|down)/, "xb"],
  [/below|under|less than|<|lower than|drops? (?:below|under)|falls? (?:below|under)/, "<"],
  [/above|over|greater than|>|higher than|rises? above/, ">"],
];
const opOf = (s: string) => OPS.find(([re]) => re.test(s))?.[1];
const OPTXT: Record<string, string> = { "<": "below", ">": "above", xa: "crosses above", xb: "crosses below" };

export function describe(c: Cond): string {
  switch (c.k) {
    case "rsi": return `RSI(${c.p}) ${OPTXT[c.op]} ${c.v}`;
    case "stoch": return `Stoch RSI ${OPTXT[c.op]} ${c.v}`;
    case "ma_ma": return `${c.ma.toUpperCase()} ${c.a} ${OPTXT[c.op]} ${c.ma.toUpperCase()} ${c.b}`;
    case "px_ma": return `Price ${OPTXT[c.op]} ${c.ma.toUpperCase()} ${c.p}`;
    case "macd": return `MACD ${OPTXT[c.op]} ${c.ref === "zero" ? "zero" : "signal"}`;
    case "bb": return `Close ${c.op === "<" ? "below" : "above"} ${c.band} Bollinger band`;
    case "st": return `Supertrend ${c.flip ? "turns" : "is"} ${c.dir === 1 ? "bullish" : "bearish"}`;
    case "vol": return `Volume > ${c.mult}× 20-bar average`;
    case "brk": return `${c.side === "high" ? "Breaks above" : "Breaks below"} ${c.p}-bar ${c.side}`;
    case "adx": return `ADX ${OPTXT[c.op]} ${c.v}`;
    case "ai": return `CoinLens AI verdict is ${c.dir === 1 ? "LONG" : "SHORT"}`;
  }
}

function parseClause(raw: string): Cond | null {
  const s = raw.trim();
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if (/golden cross/.test(s)) return { k: "ma_ma", ma: "ema", a: 50, b: 200, op: "xa" };
  if (/death cross/.test(s)) return { k: "ma_ma", ma: "ema", a: 50, b: 200, op: "xb" };
  if ((m = s.match(/(coinlens|ai|engine)[^.]*?(long|buy|bullish|short|sell|bearish)/))) return { k: "ai", dir: /long|buy|bullish/.test(m[2]) ? 1 : -1 };
  if (/stoch/.test(s)) {
    if (/oversold/.test(s)) return { k: "stoch", op: "<", v: 20 };
    if (/overbought/.test(s)) return { k: "stoch", op: ">", v: 80 };
    const op = opOf(s), v = s.match(/(\d+(?:\.\d+)?)\s*$/)?.[1] ?? s.match(/(?:above|below|over|under|than|<|>)\s*(\d+(?:\.\d+)?)/)?.[1];
    if (op && v) return { k: "stoch", op, v: +v };
  }
  if (/\brsi\b/.test(s)) {
    const p = +(s.match(/rsi\s*\(?\s*(\d+)\s*\)?\s*(?:is\s*)?(?:cross|below|above|under|over|<|>|less|greater)/)?.[1] ?? 14);
    if (/oversold/.test(s)) return { k: "rsi", op: /cross/.test(s) ? "xa" : "<", v: 30, p };
    if (/overbought/.test(s)) return { k: "rsi", op: /cross/.test(s) ? "xb" : ">", v: 70, p };
    const op = opOf(s), v = s.match(/(?:above|below|over|under|than|<|>|up|down)\s*(\d+(?:\.\d+)?)/)?.[1];
    if (op && v) return { k: "rsi", op, v: +v, p };
  }
  if ((m = s.match(/\b(ema|sma|ma)\s*\(?(\d+)\)?\s*(?:is\s*)?(cross(?:es|ed)?\s*(?:above|over|up|below|under|down)|above|below|over|under|>|<)\s*(?:the\s*)?(ema|sma|ma)?\s*\(?(\d+)\)?/))) {
    const op = opOf(m[3]) as any;
    return { k: "ma_ma", ma: m[1] === "sma" ? "sma" : "ema", a: +m[2], b: +m[5], op };
  }
  if ((m = s.match(/(?:price|close|closes)?\s*(?:is\s*)?(cross(?:es|ed)?\s*(?:above|over|below|under)|above|below|over|under|>|<)\s*(?:the\s*)?(ema|sma|ma)\s*\(?(\d+)\)?/))) {
    return { k: "px_ma", ma: m[2] === "sma" ? "sma" : "ema", p: +m[3], op: opOf(m[1]) as any };
  }
  if (/macd/.test(s)) {
    const ref = /zero|\b0\b/.test(s) ? "zero" : "signal";
    if (/bullish/.test(s)) return { k: "macd", op: "xa", ref };
    if (/bearish/.test(s)) return { k: "macd", op: "xb", ref };
    const op = opOf(s);
    if (op) return { k: "macd", op, ref };
  }
  if (/bollinger|\bbb\b|\bband/.test(s)) {
    const band = /upper|top/.test(s) ? "upper" : "lower";
    const op = /below|under|outside lower|<|touch/.test(s) && band === "lower" ? "<" : /above|over|>|touch/.test(s) && band === "upper" ? ">" : band === "lower" ? "<" : ">";
    return { k: "bb", band, op };
  }
  if (/super\s*trend/.test(s)) {
    const dir = /bull|green|\bup\b|long|buy/.test(s) ? 1 : -1;
    return { k: "st", dir, flip: /turn|flip|switch|becomes|changes/.test(s) };
  }
  if (/volume/.test(s)) {
    const x = s.match(/(\d+(?:\.\d+)?)\s*(?:x|×|times)/)?.[1];
    return { k: "vol", mult: x ? +x : 2 };
  }
  if ((m = s.match(/(\d+)\s*[- ]?(?:bar|day|candle|period|week)s?\s*(high|low)/)) || /donchian|breakout|breakdown|new high|new low/.test(s)) {
    const p = m ? +m[1] : 20;
    const side = m ? (m[2] as "high" | "low") : /low|breakdown/.test(s) ? "low" : "high";
    return { k: "brk", p, side };
  }
  if ((m = s.match(/adx\s*(?:is\s*)?(above|over|>|below|under|<)\s*(\d+)/))) return { k: "adx", op: /above|over|>/.test(m[1]) ? ">" : "<", v: +m[2] };
  return null;
}

export function parseRules(text: string): Parsed {
  let s = ` ${text.toLowerCase().replace(/[“”]/g, '"').replace(/\s+/g, " ")} `;
  const rules: Rules = { side: "long", entry: [], exit: [] };
  const understood: string[] = [];
  let m: RegExpMatchArray | null;
  const take = (re: RegExp) => { const r = s.match(re); if (r) s = s.replace(re, " , "); return r; };

  if ((m = take(/(?:stop[- ]?loss|\bsl\b)\s*(?:of|at|=|:|is)?\s*(\d+(?:\.\d+)?)\s*(?:x\s*)?atr/))) { rules.slAtr = +m[1]; understood.push(`Stop-loss ${m[1]}× ATR`); }
  else if ((m = take(/(?:stop[- ]?loss|\bsl\b)\s*(?:of|at|=|:|is)?\s*(\d+(?:\.\d+)?)\s*%/))) { rules.slPct = +m[1]; understood.push(`Stop-loss ${m[1]}%`); }
  if ((m = take(/(?:take[- ]?profit|\btp\b|target)\s*(?:of|at|=|:|is)?\s*(\d+(?:\.\d+)?)\s*(?:x\s*)?atr/))) { rules.tpAtr = +m[1]; understood.push(`Take-profit ${m[1]}× ATR`); }
  else if ((m = take(/(?:take[- ]?profit|\btp\b|target)\s*(?:of|at|=|:|is)?\s*(\d+(?:\.\d+)?)\s*r\b/))) { rules.tpR = +m[1]; understood.push(`Take-profit ${m[1]}R`); }
  else if ((m = take(/(?:take[- ]?profit|\btp\b|target)\s*(?:of|at|=|:|is)?\s*(\d+(?:\.\d+)?)\s*%/))) { rules.tpPct = +m[1]; understood.push(`Take-profit ${m[1]}%`); }
  if ((m = take(/trailing\s*(?:stop)?\s*(?:of)?\s*(\d+(?:\.\d+)?)\s*%/))) { rules.trailPct = +m[1]; understood.push(`Trailing stop ${m[1]}%`); }
  if ((m = take(/(?:max(?:imum)?|after|within|hold(?: for)?)\s*(\d+)\s*(?:bars|candles)/))) { rules.maxBars = +m[1]; understood.push(`Max hold ${m[1]} bars`); }

  const split = s.split(/\b(?:exit|sell|close(?: the)?(?: position| trade)?|cover|take profits?)\s*(?:when|if|on|once|at)\b|\bexit\b/);
  const entryTxt = split[0], exitTxt = split.slice(1).join(" and ");
  if (/\bshort\b|\bgo short\b|\bsell short\b/.test(entryTxt)) rules.side = "short";
  const clauses = (t: string) =>
    t.split(/\band\b|,|;|&|\+|\bthen\b|\.\s/)
      .map((x) => x.replace(/^(?:\s*(?:buy|long|short|go|enter|entry|open|when|if|on|once|the|a|an|position|trade)\b\s*)+/, "").trim())
      .filter((x) => x.replace(/[^a-z0-9]/g, "").length > 1);
  const ignored: string[] = [];
  clauses(entryTxt).forEach((c) => { const p = parseClause(c); if (p) rules.entry.push(p); else ignored.push(c); });
  clauses(exitTxt).forEach((c) => { const p = parseClause(c); if (p) rules.exit.push(p); else ignored.push(c); });
  return { rules, understood: [`${rules.side === "long" ? "Long" : "Short"} strategy`, ...rules.entry.map((c) => `Entry: ${describe(c)}`), ...rules.exit.map((c) => `Exit: ${describe(c)}`), ...understood], ignored };
}

/* ------------------------------ backtester ------------------------------ */
export interface BtTrade { side: "long" | "short"; entryTime: number; exitTime: number; entry: number; exit: number; pnlPct: number; reason: string; bars: number }
export interface BtResult {
  trades: BtTrade[];
  equity: { time: number; value: number }[];
  hold: { time: number; value: number }[];
  metrics: { totalReturn: number; buyHold: number; winRate: number; trades: number; profitFactor: number; maxDrawdown: number; sharpe: number; avgWin: number; avgLoss: number; expectancy: number; avgBars: number; exposure: number; best: number; worst: number };
  markers: { time: number; kind: "entry" | "exit"; side: "long" | "short"; win?: boolean }[];
}

/** Condition evaluator over one candle series (indicators computed lazily, once) */
export function makeTester(c: Candle[]) {
  const close = c.map((x) => x.close);
  const memo = new Map<string, any>();
  const get = <T,>(k: string, f: () => T): T => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  const A = get("atr", () => atr(c));
  // CoinLens AI = the live trend-breakout rule (same code as the chart verdict), fired on the breakout candle
  const aiSig = get("ai", () => {
    const m = new Map<number, number>();
    if (c.length < 80) return m;
    const step = c[1].time - c[0].time;
    const tf: SwingTf = step >= 86400 ? "1d" : "4h";
    swingSignals(c, tf === "1d" ? c : dailyFrom(c), tf).forEach((sg) => m.set(sg.i, sg.dir));
    return m;
  });
  const aiDir = (i: number) => aiSig.get(i) ?? 0;
  const cmp = (op: string, a: number[] | ((j: number) => number), b: number | number[], i: number) => {
    const va = (j: number) => (typeof a === "function" ? a(j) : a[j]);
    const vb = (j: number) => (typeof b === "number" ? b : b[j]);
    const x = va(i), y = vb(i), xp = va(i - 1), yp = vb(i - 1);
    if (![x, y].every(Number.isFinite)) return false;
    if (op === "<") return x < y;
    if (op === ">") return x > y;
    if (!Number.isFinite(xp) || !Number.isFinite(yp)) return false;
    return op === "xa" ? xp <= yp && x > y : xp >= yp && x < y;
  };
  const ma = (t: "ema" | "sma", p: number) => get(`${t}${p}`, () => (t === "ema" ? ema(close, p) : sma(close, p)));
  const test = (cd: Cond, i: number): boolean => {
    switch (cd.k) {
      case "rsi": return cmp(cd.op, get(`rsi${cd.p}`, () => rsi(close, cd.p)), cd.v, i);
      case "stoch": return cmp(cd.op, get("stoch", () => stochRsi(close)).k, cd.v, i);
      case "ma_ma": return cmp(cd.op, ma(cd.ma, cd.a), ma(cd.ma, cd.b), i);
      case "px_ma": return cmp(cd.op, close, ma(cd.ma, cd.p), i);
      case "macd": { const m = get("macd", () => macd(close)); return cmp(cd.op, m.line, cd.ref === "zero" ? 0 : m.signal, i); }
      case "bb": { const b = get("bb", () => bollinger(close)); return cd.band === "lower" ? (cd.op === "<" ? c[i].low <= b.lower[i] : close[i] > b.lower[i]) : cd.op === ">" ? c[i].high >= b.upper[i] : close[i] < b.upper[i]; }
      case "st": { const s = get("st", () => supertrend(c)).dir; return s[i] === cd.dir && (!cd.flip || s[i - 1] !== cd.dir); }
      case "vol": { if (i < 21) return false; let s = 0; for (let j = i - 20; j < i; j++) s += c[j].volume; return c[i].volume > (s / 20) * cd.mult; }
      case "brk": { const d = get(`dc${cd.p}`, () => donchian(c, cd.p)); return cd.side === "high" ? close[i] > d.upper[i] : close[i] < d.lower[i]; }
      case "adx": return cmp(cd.op, get("adx", () => adx(c)).adx, cd.v, i);
      case "ai": return aiDir(i) === cd.dir;
    }
  };

  return { test, A };
}

/** Live check for a deployed strategy on the last CLOSED candle */
export function liveSignal(c: Candle[], rules: Rules): { entry: boolean; exit: boolean; price: number; stop: number | null; tp: number | null; time: number } | null {
  if (c.length < 80) return null;
  const { test, A } = makeTester(c);
  const i = c.length - 2; // last closed bar
  const dir = rules.side === "long" ? 1 : -1;
  const entry = rules.entry.length > 0 && rules.entry.every((cd) => test(cd, i));
  const exit = rules.exit.length > 0 && rules.exit.some((cd) => test(cd, i));
  const px = c[c.length - 1].close;
  const a = A[i] || px * 0.02;
  const stop = rules.slAtr ? px - dir * rules.slAtr * a : rules.slPct ? px * (1 - dir * rules.slPct / 100) : null;
  const risk = stop !== null ? Math.abs(px - stop) : null;
  const tp = rules.tpAtr ? px + dir * rules.tpAtr * a : rules.tpR && risk ? px + dir * rules.tpR * risk : rules.tpPct ? px * (1 + dir * rules.tpPct / 100) : null;
  return { entry, exit, price: px, stop, tp, time: c[i].time };
}

export function backtest(c: Candle[], rules: Rules, feePct = 0.1): BtResult {
  const close = c.map((x) => x.close);
  const { test, A } = makeTester(c);
  const dir = rules.side === "long" ? 1 : -1;
  const start = 60;
  let eq = 1, pos: null | { entry: number; i: number; stop: number | null; tp: number | null; peak: number } = null;
  const trades: BtTrade[] = [], equity: BtResult["equity"] = [], markers: BtResult["markers"] = [];
  const barRets: number[] = [];
  let inBars = 0, prevEq = 1;
  const fee = feePct / 100;

  const closePos = (i: number, price: number, reason: string) => {
    const p = pos!;
    const gross = dir * (price - p.entry) / p.entry;
    const net = gross - 2 * fee;
    eq = eq * (1 + net);
    trades.push({ side: rules.side, entryTime: c[p.i].time, exitTime: c[i].time, entry: p.entry, exit: price, pnlPct: net * 100, reason, bars: i - p.i });
    markers.push({ time: c[i].time, kind: "exit", side: rules.side, win: net > 0 });
    pos = null;
  };

  for (let i = start; i < c.length; i++) {
    if (pos) {
      inBars++;
      const bar = c[i];
      // intrabar stops (stop checked first — conservative)
      if (pos.stop !== null && (dir === 1 ? bar.low <= pos.stop : bar.high >= pos.stop)) closePos(i, dir === 1 ? Math.min(bar.open, pos.stop) : Math.max(bar.open, pos.stop), "Stop-loss");
      else if (pos.tp !== null && (dir === 1 ? bar.high >= pos.tp : bar.low <= pos.tp)) closePos(i, dir === 1 ? Math.max(bar.open, pos.tp) : Math.min(bar.open, pos.tp), "Take-profit");
      else {
        if (rules.trailPct) {
          pos.peak = dir === 1 ? Math.max(pos.peak, bar.high) : Math.min(pos.peak, bar.low);
          const trail = pos.peak * (1 - dir * rules.trailPct / 100);
          pos.stop = pos.stop === null ? trail : dir === 1 ? Math.max(pos.stop, trail) : Math.min(pos.stop, trail);
        }
        if (rules.exit.length && rules.exit.some((cd) => test(cd, i))) closePos(i, bar.close, "Exit rule");
        else if (rules.maxBars && i - pos.i >= rules.maxBars) closePos(i, bar.close, "Time exit");
      }
    } else if (i < c.length - 1 && rules.entry.length && rules.entry.every((cd) => test(cd, i))) {
      const entry = c[i].close;
      const a = A[i] || entry * 0.02;
      const stop = rules.slAtr ? entry - dir * rules.slAtr * a : rules.slPct ? entry * (1 - dir * rules.slPct / 100) : null;
      const risk = stop !== null ? Math.abs(entry - stop) : null;
      const tp = rules.tpAtr ? entry + dir * rules.tpAtr * a : rules.tpR && risk ? entry + dir * rules.tpR * risk : rules.tpPct ? entry * (1 + dir * rules.tpPct / 100) : null;
      pos = { entry, i, stop, tp, peak: entry };
      markers.push({ time: c[i].time, kind: "entry", side: rules.side });
    }
    const mark = pos ? eq * (1 + dir * (c[i].close - pos.entry) / pos.entry - fee) : eq;
    equity.push({ time: c[i].time, value: mark * 10000 });
    barRets.push(mark / prevEq - 1);
    prevEq = mark;
  }
  if (pos) closePos(c.length - 1, c[c.length - 1].close, "End of data");
  if (equity.length) equity[equity.length - 1].value = eq * 10000;

  const hold = c.slice(start).map((x) => ({ time: x.time, value: (x.close / c[start].close) * 10000 }));
  const wins = trades.filter((t) => t.pnlPct > 0), losses = trades.filter((t) => t.pnlPct <= 0);
  const gW = wins.reduce((s, t) => s + t.pnlPct, 0), gL = -losses.reduce((s, t) => s + t.pnlPct, 0);
  let peak = -Infinity, mdd = 0;
  equity.forEach((e) => { peak = Math.max(peak, e.value); mdd = Math.max(mdd, (peak - e.value) / peak); });
  const mean = barRets.reduce((s, x) => s + x, 0) / (barRets.length || 1);
  const sd = Math.sqrt(barRets.reduce((s, x) => s + (x - mean) ** 2, 0) / (barRets.length || 1));
  const barsPerYear = c.length > 1 ? (365 * 86400) / Math.max(60, c[1].time - c[0].time) : 365;
  return {
    trades, equity, hold, markers,
    metrics: {
      totalReturn: (eq - 1) * 100,
      buyHold: ((c[c.length - 1].close - c[start].close) / c[start].close) * 100 * dir,
      winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
      trades: trades.length,
      profitFactor: gL ? gW / gL : gW ? Infinity : 0,
      maxDrawdown: mdd * 100,
      sharpe: sd ? (mean / sd) * Math.sqrt(barsPerYear) : 0,
      avgWin: wins.length ? gW / wins.length : 0,
      avgLoss: losses.length ? -gL / losses.length : 0,
      expectancy: trades.length ? trades.reduce((s, t) => s + t.pnlPct, 0) / trades.length : 0,
      avgBars: trades.length ? trades.reduce((s, t) => s + t.bars, 0) / trades.length : 0,
      exposure: (inBars / Math.max(1, c.length - start)) * 100,
      best: trades.length ? Math.max(...trades.map((t) => t.pnlPct)) : 0,
      worst: trades.length ? Math.min(...trades.map((t) => t.pnlPct)) : 0,
    },
  };
}

export const PRESETS: { name: string; tag: string; rules: string }[] = [
  { name: "RSI Reversal", tag: "Mean reversion", rules: "Buy when RSI crosses above 30 and price above EMA 200. Exit when RSI above 70. Stop loss 4%, take profit 8%." },
  { name: "Golden Cross Trend", tag: "Trend following", rules: "Buy when EMA 50 crosses above EMA 200. Exit when EMA 50 crosses below EMA 200. Stop loss 10%." },
  { name: "Supertrend Rider", tag: "Trend following", rules: "Buy when Supertrend turns bullish and ADX above 20. Exit when Supertrend turns bearish." },
  { name: "Bollinger Snapback", tag: "Mean reversion", rules: "Buy when close below lower Bollinger band and RSI below 35. Exit when RSI above 60. Stop loss 3%." },
  { name: "MACD Momentum", tag: "Momentum", rules: "Buy when MACD crosses above signal and price above EMA 50. Exit when MACD crosses below signal. Stop loss 3%, take profit 6%." },
  { name: "Turtle Breakout", tag: "Breakout", rules: "Buy on 20 bar high breakout and volume above 1.5x. Exit on 10 bar low breakout. Stop loss 2 ATR." },
  { name: "Short the Rip", tag: "Short", rules: "Short when RSI above 72 and price below EMA 200. Exit when RSI below 45. Stop loss 3%, take profit 6%." },
  { name: "CoinLens AI", tag: "AI engine", rules: "Buy when CoinLens AI says long. Exit when CoinLens AI says short. Stop loss 1.5 ATR, take profit 4R." },
];
