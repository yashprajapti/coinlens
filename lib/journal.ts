/** Resolves open AI setups against the candles printed since they were logged. */
import { getCandles } from "./market";
import type { Setup } from "./store";
import type { Timeframe } from "./coins";

const EXPIRY: Record<string, number> = { "5m": 4 * 3.6e6, "15m": 12 * 3.6e6, "1h": 3 * 86400e3, "4h": 10 * 86400e3, "1d": 45 * 86400e3 };

export async function resolveSetups(setups: Setup[]): Promise<{ id: string; status: Setup["status"] }[]> {
  const open = setups.filter((s) => s.status === "open" || s.status === "tp1" || s.status === "tp2");
  const out: { id: string; status: Setup["status"] }[] = [];
  for (const s of open) {
    try {
      const c = await getCandles(s.symbol, s.tf as Timeframe);
      const after = c.filter((x) => x.time * 1000 > s.createdAt);
      const long = s.action === "LONG";
      let status: Setup["status"] = "open";
      for (const k of after) {
        const hitSl = long ? k.low <= s.stop : k.high >= s.stop;
        const hit = (lvl: number) => (long ? k.high >= lvl : k.low <= lvl);
        if (status === "open" && hitSl) { status = "sl"; break; }
        if (status !== "open" && hitSl) break; // already banked a target, stopped out on the rest
        if (hit(s.tp3)) { status = "tp3"; break; }
        if (hit(s.tp2)) status = "tp2";
        else if (hit(s.tp1) && status === "open") status = "tp1";
      }
      if (status === "open" && Date.now() - s.createdAt > (EXPIRY[s.tf] ?? 10 * 86400e3)) status = "expired";
      const rank = { open: 0, tp1: 1, tp2: 2, tp3: 3, sl: 4, expired: 4 } as const;
      if (status !== s.status && rank[status] > rank[s.status]) out.push({ id: s.id, status });
    } catch {}
  }
  return out;
}
