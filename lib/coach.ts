/**
 * AI Trade Coach — reads YOUR paper trades + journal and finds the habits that cost money.
 * Everything is computed from your own data (no guessing): each finding shows its evidence.
 */
import type { JournalDay, Trade } from "./store";

export interface Finding { kind: "fix" | "keep"; title: string; evidence: string; action: string; impact: number }
export interface CoachReport {
  period: string; trades: number; wins: number; winRate: number; net: number; pf: number | null; avgWin: number; avgLoss: number;
  score: number; grade: "A" | "B" | "C" | "D"; findings: Finding[]; plan: string[];
  bySource: { label: string; n: number; win: number; pnl: number }[]; byTf: { tf: string; n: number; win: number; pnl: number }[];
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const stat = (t: Trade[]) => ({ n: t.length, win: t.length ? t.filter((x) => (x.pnl ?? 0) > 0).length / t.length : 0, pnl: sum(t.map((x) => x.pnl ?? 0)) });
const usd = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2)} USDT`;

export function coachReport(all: Trade[], journal: Record<string, JournalDay> = {}, days = 30): CoachReport {
  const since = Date.now() - days * 86400e3;
  const t = all.filter((x) => x.status === "closed" && (x.closedAt ?? x.openedAt) >= since).sort((a, b) => a.openedAt - b.openedAt);
  const wins = t.filter((x) => (x.pnl ?? 0) > 0), losses = t.filter((x) => (x.pnl ?? 0) <= 0);
  const gw = sum(wins.map((x) => x.pnl!)), gl = -sum(losses.map((x) => x.pnl ?? 0));
  const f: Finding[] = [];

  // 1. trading against / without the engine
  const ai = t.filter((x) => x.source === "ai"), man = t.filter((x) => x.source === "manual"), strat = t.filter((x) => x.source === "strategy");
  const sa = stat(ai), sm = stat(man);
  if (man.length >= 3 && sm.pnl < 0 && sm.pnl < sa.pnl) f.push({ kind: "fix", title: "Manual trades are losing money", evidence: `${man.length} manual trades: ${Math.round(sm.win * 100)}% winners, ${usd(sm.pnl)} — vs ${ai.length} engine setups: ${usd(sa.pnl)}.`, action: "Only take trades when the chart shows a live Strong/Good setup. No setup = no trade.", impact: -sm.pnl });
  else if (ai.length >= 3 && sa.pnl > 0) f.push({ kind: "keep", title: "Following the engine is working", evidence: `${ai.length} engine setups made ${usd(sa.pnl)} (${Math.round(sa.win * 100)}% winners).`, action: "Keep waiting for validated setups.", impact: 0 });

  // 2. no stop-loss
  const noSl = t.filter((x) => !x.stop), sn = stat(noSl);
  if (noSl.length >= 2 && sn.pnl < 0) f.push({ kind: "fix", title: "Trades without a stop-loss", evidence: `${noSl.length} trades had no stop and lost ${usd(sn.pnl)} together.`, action: "Every trade gets the engine's stop before you press buy. The ticket fills it in for you.", impact: -sn.pnl });

  // 3. revenge trading: new trade within 45 min after a loss
  const rev: Trade[] = [];
  for (let i = 1; i < t.length; i++) { const p = t[i - 1]; if ((p.pnl ?? 0) < 0 && p.closedAt && t[i].openedAt - p.closedAt < 45 * 60e3 && t[i].openedAt >= p.closedAt) rev.push(t[i]); }
  const sr = stat(rev);
  if (rev.length >= 2 && sr.pnl < 0) f.push({ kind: "fix", title: "Revenge trading after a loss", evidence: `${rev.length} trades were opened within 45 min of a loss: ${Math.round(sr.win * 100)}% winners, ${usd(sr.pnl)}.`, action: "After a stop-out, take a 1-hour break. Setups come back; the lost money comes back only with discipline.", impact: -sr.pnl });

  // 4. overtrading days
  const byDay = new Map<string, Trade[]>();
  t.forEach((x) => { const d = new Date(x.openedAt).toDateString(); byDay.set(d, [...(byDay.get(d) ?? []), x]); });
  const busy = [...byDay.values()].filter((d) => d.length > 3).flat(), sb = stat(busy);
  if (busy.length >= 4 && sb.pnl < 0) f.push({ kind: "fix", title: "Overtrading", evidence: `On days with more than 3 trades you made ${usd(sb.pnl)} (${busy.length} trades).`, action: "Cap yourself at 2–3 trades a day — set Max open trades in the Risk manager.", impact: -sb.pnl });

  // 5. high leverage
  const hiLev = t.filter((x) => x.leverage > 5), sl = stat(hiLev);
  if (hiLev.length >= 2 && sl.pnl < 0) f.push({ kind: "fix", title: "Leverage too high", evidence: `${hiLev.length} trades above 5× lost ${usd(sl.pnl)}.`, action: "Size by risk (1% per trade), not by leverage. 2–3× is plenty for 4H setups.", impact: -sl.pnl });

  // 6. holding losers longer than winners
  const dur = (x: Trade) => ((x.closedAt ?? x.openedAt) - x.openedAt) / 3.6e6;
  const aw = wins.length ? sum(wins.map(dur)) / wins.length : 0, al = losses.length ? sum(losses.map(dur)) / losses.length : 0;
  if (wins.length >= 3 && losses.length >= 3 && al > aw * 1.8 && al > 2) f.push({ kind: "fix", title: "Cutting winners early, holding losers", evidence: `Winners held ${aw.toFixed(1)} h on average, losers ${al.toFixed(1)} h.`, action: "Let the plan work: book 50% at TP1, move the stop to entry, and let the rest run to TP2.", impact: gl * 0.2 });

  // 7. worst timeframe
  const tfs = [...new Set(t.map((x) => x.tf || "?"))].map((tf) => ({ tf, ...stat(t.filter((x) => (x.tf || "?") === tf)) })).sort((a, b) => a.pnl - b.pnl);
  const worst = tfs[0];
  if (worst && worst.n >= 3 && worst.pnl < 0 && tfs.length > 1) f.push({ kind: "fix", title: `${worst.tf.toUpperCase()} is your worst timeframe`, evidence: `${worst.n} trades on ${worst.tf.toUpperCase()}: ${Math.round(worst.win * 100)}% winners, ${usd(worst.pnl)}.`, action: worst.tf === "5m" || worst.tf === "15m" ? "Scalping had no edge after fees in our tests too — move to 4H setups." : `Pause ${worst.tf.toUpperCase()} trades for two weeks and compare.`, impact: -worst.pnl });

  // 8. long vs short
  const L = stat(t.filter((x) => x.side === "LONG")), S = stat(t.filter((x) => x.side === "SHORT"));
  if (L.n >= 3 && S.n >= 3 && Math.sign(L.pnl) !== Math.sign(S.pnl)) { const bad = L.pnl < S.pnl ? "LONG" : "SHORT", b = bad === "LONG" ? L : S; f.push({ kind: "fix", title: `Your ${bad.toLowerCase()}s lose money`, evidence: `${b.n} ${bad} trades: ${usd(b.pnl)} (${Math.round(b.win * 100)}% winners).`, action: `Only take ${bad.toLowerCase()}s when the daily trend agrees (the engine checks this for you).`, impact: -b.pnl }); }

  // 9. journal mood
  const J = Object.entries(journal).filter(([d]) => Date.parse(d) >= since);
  const bad = J.filter(([, j]) => j.mood === "bad"), good = J.filter(([, j]) => j.mood !== "bad");
  if (bad.length >= 2 && good.length >= 2) { const pb = sum(bad.map(([, j]) => j.pnl)), pg = sum(good.map(([, j]) => j.pnl)); if (pb < 0 && pb / bad.length < pg / good.length) f.push({ kind: "fix", title: "Trading on bad-mood days", evidence: `${bad.length} "bad mood" days in your journal: ₹${Math.round(pb).toLocaleString("en-IN")} total.`, action: "On a bad day, don't trade — just watch the alerts.", impact: -pb / 88 }); }

  if (t.length >= 5 && gl > 0 && gw / gl > 1.3) f.push({ kind: "keep", title: "Positive profit factor", evidence: `You make ${(gw / gl).toFixed(2)}× what you lose.`, action: "Keep the same risk per trade — don't size up after wins.", impact: 0 });
  if (t.filter((x) => x.stop).length === t.length && t.length >= 5) f.push({ kind: "keep", title: "Every trade had a stop-loss", evidence: `${t.length}/${t.length} trades were protected.`, action: "This is the habit that keeps accounts alive.", impact: 0 });

  const fixes = f.filter((x) => x.kind === "fix").sort((a, b) => b.impact - a.impact);
  const keeps = f.filter((x) => x.kind === "keep");
  const winRate = t.length ? wins.length / t.length : 0;
  const pf = gl > 0 ? gw / gl : wins.length ? null : 0;
  let score = 70 + (pf === null ? 15 : Math.max(-25, Math.min(20, ((pf ?? 0) - 1) * 25))) - fixes.length * 7 + keeps.length * 3;
  if (!t.length) score = 0;
  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade = score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";
  const plan = [
    ...fixes.slice(0, 3).map((x) => x.action),
    "Risk 1% per trade and let the Risk manager lock trading after the daily loss limit.",
    "Turn on automatic setup alerts so you only act when a validated setup fires.",
  ].slice(0, 4);
  return {
    period: `last ${days} days`, trades: t.length, wins: wins.length, winRate, net: gw - gl, pf, avgWin: wins.length ? gw / wins.length : 0, avgLoss: losses.length ? gl / losses.length : 0,
    score, grade, findings: [...fixes, ...keeps],
    plan, bySource: [["Engine setups", ai], ["Manual", man], ["Deployed strategies", strat]].filter(([, x]) => (x as Trade[]).length).map(([l, x]) => ({ label: l as string, ...stat(x as Trade[]) })),
    byTf: tfs.map(({ tf, n, win, pnl }) => ({ tf, n, win, pnl })),
  };
}
