/** Risk manager: position size in ₹, daily loss lock, max open trades and a correlation guard. */
import { COINS } from "./coins";
import type { RiskCfg, Trade } from "./store";

/** crypto moves in clusters — two longs on SOL and AVAX are really one bigger bet */
export function groupOf(sym: string): string {
  if (sym === "BTC") return "bitcoin";
  if (sym === "PAXG") return "gold";
  const c = COINS.find((x) => x.symbol === sym);
  if (c?.sector === "Meme") return "meme coins";
  if (sym === "ETH") return "ethereum";
  return "altcoins";
}

export interface RiskCheck { ok: boolean; blocks: string[]; warns: string[]; todayPnl: number; limit: number; open: number }
export function riskCheck(trades: Trade[], risk: RiskCfg, balance: number, symbol: string, side: "LONG" | "SHORT"): RiskCheck {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const todayPnl = trades.filter((t) => t.status === "closed" && (t.closedAt ?? 0) >= +start).reduce((a, t) => a + (t.pnl ?? 0), 0);
  const openT = trades.filter((t) => t.status === "open");
  const equity = balance + openT.reduce((a, t) => a + t.margin, 0);
  const limit = (equity * risk.dailyLossPct) / 100;
  const blocks: string[] = [], warns: string[] = [];
  if (todayPnl <= -limit && limit > 0) blocks.push(`Daily loss limit hit (${todayPnl.toFixed(2)} USDT today, limit −${limit.toFixed(2)}). Trading is locked until tomorrow — this is what protects your account on a bad day.`);
  if (openT.length >= risk.maxOpen) blocks.push(`You already have ${openT.length} open trades (max ${risk.maxOpen}). Close one first.`);
  if (openT.some((t) => t.symbol === symbol && t.side === side)) warns.push(`You already have a ${side} on ${symbol} open.`);
  const g = groupOf(symbol);
  const same = openT.filter((t) => t.side === side && groupOf(t.symbol) === g && t.symbol !== symbol);
  if (risk.correlationGuard && g === "altcoins" && same.length >= 2) blocks.push(`Correlation guard: ${same.map((t) => t.symbol).join(" + ")} are already ${side} — altcoins move together, a third would stack the same risk.`);
  else if (same.length >= 1) warns.push(`${same.map((t) => t.symbol).join(", ")} is also ${side} in the same group (${g}) — these usually move together.`);
  if (todayPnl < 0 && todayPnl > -limit && -todayPnl > limit * 0.6) warns.push(`You're at ${Math.round((-todayPnl / limit) * 100)}% of today's loss limit — consider half size.`);
  return { ok: !blocks.length, blocks, warns, todayPnl, limit, open: openT.length };
}

/** real-money sizing in rupees: a stop-out loses exactly riskPct of capital */
export function inrSize(risk: RiskCfg, entry: number, stop: number, leverage = 1) {
  const riskInr = (risk.capitalInr * risk.riskPct) / 100;
  const riskUsd = riskInr / (risk.usdInr || 88);
  const qty = riskUsd / Math.max(1e-12, Math.abs(entry - stop));
  const notionalInr = qty * entry * (risk.usdInr || 88);
  return { riskInr, qty, notionalInr, marginInr: notionalInr / Math.max(1, leverage), tooBig: notionalInr / Math.max(1, leverage) > risk.capitalInr };
}
export const inr = (x: number) => "₹" + Math.round(x).toLocaleString("en-IN");
