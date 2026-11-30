"use client";
import { useEffect, useRef, useState } from "react";
import { getCoinMeta, getFearGreed, getGlobal, getStatus, getTickers, onStatus, streamPrices, type CoinMeta, type FearGreed, type GlobalStats, type Ticker } from "./market";
import { getNews, type NewsItem } from "./news";

/** 24h tickers for the tracked coins, refreshed every 15s and patched by the live WebSocket stream */
export function useTickers() {
  const [t, setT] = useState<Record<string, Ticker>>({});
  useEffect(() => {
    let alive = true;
    const load = () => getTickers().then((x) => alive && setT((prev) => ({ ...prev, ...x })));
    load();
    const iv = setInterval(load, 15_000);
    const stop = streamPrices((p) =>
      setT((prev) => {
        const next = { ...prev };
        Object.entries(p).forEach(([s, price]) => {
          const o = next[s];
          if (o) next[s] = { ...o, price, change24h: o.open24h ? ((price - o.open24h) / o.open24h) * 100 : o.change24h };
        });
        return next;
      })
    );
    return () => { alive = false; clearInterval(iv); stop(); };
  }, []);
  return t;
}

export function useMeta() {
  const [m, setM] = useState<Record<string, CoinMeta>>({});
  useEffect(() => { getCoinMeta().then(setM); }, []);
  return m;
}
export function useFng() {
  const [f, setF] = useState<FearGreed | null>(null);
  useEffect(() => { getFearGreed().then(setF); }, []);
  return f;
}
export function useGlobal() {
  const [g, setG] = useState<GlobalStats | null>(null);
  useEffect(() => { getGlobal().then(setG); }, []);
  return g;
}
export function useNews() {
  const [n, setN] = useState<{ items: NewsItem[]; source: "live" | "demo" } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = (f = false) => getNews(f).then((x) => alive && setN(x));
    load();
    const iv = setInterval(() => load(true), 300_000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  return n;
}
export function useFeedStatus() {
  const [s, setS] = useState(getStatus());
  useEffect(() => {
    const off = onStatus(setS);
    return () => { off(); };
  }, []);
  return s;
}

/** Remembers the previous value to flash green / red on change */
export function usePrevious<T>(v: T) {
  const r = useRef<T>(v);
  const prev = r.current;
  useEffect(() => { r.current = v; }, [v]);
  return prev;
}

export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}
