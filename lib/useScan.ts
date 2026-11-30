"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { scan, type Analysis } from "./analysis";
import type { Timeframe } from "./coins";
import type { Levels } from "./engine";
import { getExchange } from "./market";

export interface ScanRow { symbol: string; tf: Timeframe; action: string; confidence: number; score: number; price: number; levels: Levels | null; regime: string; reasons: string[]; lanes: { lane: string; score: number }[]; spark: number[]; strategies: number; bull: number; bear: number; setup: string | null; strength: string | null; hit: number | null; watch: { dir: number; level: number; distAtr: number } | null; lean: number; leanLabel: string | null }

const cache = new Map<string, { at: number; rows: Record<string, ScanRow> }>();

function toRow(a: Analysis): ScanRow | null {
  const v = a.verdict;
  if (!v) return null;
  return {
    symbol: a.symbol, tf: a.tf, action: v.action, confidence: v.confidence, score: v.score, price: v.price, levels: v.levels, regime: v.regime, reasons: v.reasons,
    lanes: v.lanes.map((l) => ({ lane: l.lane, score: l.score })), spark: a.candles.slice(-48).map((c) => c.close), strategies: v.strategies.length,
    bull: v.strategies.filter((s) => s.signal > 0).length, bear: v.strategies.filter((s) => s.signal < 0).length, setup: v.setup?.name ?? null, strength: v.action !== "WAIT" ? v.strength?.label ?? null : null, hit: v.action !== "WAIT" ? v.strength?.hit ?? null : null, watch: v.watch ? { dir: v.watch.dir, level: v.watch.level, distAtr: v.watch.distAtr } : null,
    lean: v.read?.lean ?? 0, leanLabel: v.read ? `${v.read.label}${v.read.lean ? ` ${v.read.agree}/5` : ""}` : null,
  };
}

/** Scans a list of coins on one timeframe; results are cached for 2 minutes across pages */
export function useScan(symbols: string[], tf: Timeframe, enabled = true) {
  const key = `${getExchange()}:${tf}:${symbols.join(",")}`;
  const [rows, setRows] = useState<Record<string, ScanRow>>(() => cache.get(key)?.rows ?? {});
  const [running, setRunning] = useState(false);
  const run = useRef(0);

  const start = useCallback(
    async (force = false) => {
      const hit = cache.get(key);
      if (!force && hit && Date.now() - hit.at < 120_000) { setRows(hit.rows); return; }
      const id = ++run.current;
      setRunning(true);
      const acc: Record<string, ScanRow> = force ? {} : { ...(hit?.rows ?? {}) };
      if (force) setRows({});
      await scan(symbols, tf, (a) => {
        if (id !== run.current) return;
        const r = toRow(a);
        if (r) { acc[a.symbol] = r; setRows({ ...acc }); }
      });
      if (id === run.current) {
        cache.set(key, { at: Date.now(), rows: acc });
        setRunning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  useEffect(() => {
    if (enabled) start();
    return () => { run.current++; };
  }, [start, enabled]);

  return { rows, running, progress: Object.keys(rows).length / (symbols.length || 1), rescan: () => start(true) };
}
