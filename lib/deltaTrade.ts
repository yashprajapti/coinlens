"use client";
/** Delta Exchange one-click: keys live only in this browser (localStorage), never in the database. */
export interface DeltaCreds { key: string; secret: string; env: "testnet" | "live" }
const K = "coinlens:delta";
export function getDelta(): DeltaCreds | null {
  try { const d = JSON.parse(localStorage.getItem(K) || "null"); return d?.key && d?.secret ? d : null; } catch { return null; }
}
export function setDelta(d: DeltaCreds | null) { try { d ? localStorage.setItem(K, JSON.stringify(d)) : localStorage.removeItem(K); } catch {} }
async function post(body: any) {
  const r = await fetch("/api/delta/trade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}
export const deltaBalance = (c: DeltaCreds) => post({ action: "balance", ...c });
export const deltaOrder = (c: DeltaCreds, order: { symbol: string; side: "LONG" | "SHORT"; qty: number; stop: number; tp1?: number; tp2?: number; leverage?: number }) => post({ action: "order", ...c, order });
