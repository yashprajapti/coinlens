"use client";

import { useEffect, useRef } from "react";
import { ColorType, createChart, LineStyle, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import type { Candle } from "@/lib/market";

const TZ = -new Date().getTimezoneOffset() * 60;
const T = (x: number) => (x + TZ) as UTCTimestamp;
const opts = (el: HTMLElement, h: number) => ({
  width: el.clientWidth,
  height: h,
  layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8391A7", fontSize: 11, fontFamily: "var(--font-geist-mono), monospace" },
  grid: { vertLines: { color: "rgba(126,231,255,0.035)" }, horzLines: { color: "rgba(126,231,255,0.035)" } },
  rightPriceScale: { borderColor: "rgba(255,255,255,0.06)" },
  timeScale: { borderColor: "rgba(255,255,255,0.06)", timeVisible: true },
  handleScroll: false,
  handleScale: false,
});

function useResize(el: React.RefObject<HTMLDivElement>, chart: React.MutableRefObject<any>) {
  useEffect(() => {
    if (!el.current) return;
    const ro = new ResizeObserver(() => el.current && chart.current?.applyOptions({ width: el.current.clientWidth }));
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [el, chart]);
}

export function EquityChart({ equity, hold, height = 260 }: { equity: { time: number; value: number }[]; hold: { time: number; value: number }[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<any>(null);
  useResize(el, chart);
  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, opts(el.current, height));
    chart.current = c;
    const up = (equity[equity.length - 1]?.value ?? 0) >= 10000;
    const a = c.addAreaSeries({ lineColor: up ? "#2EF2C8" : "#FF4D6D", topColor: up ? "rgba(46,242,200,.28)" : "rgba(255,77,109,.25)", bottomColor: "rgba(0,0,0,0)", lineWidth: 2, priceLineVisible: false });
    a.setData(equity.map((p) => ({ time: T(p.time), value: p.value })));
    const h = c.addLineSeries({ color: "rgba(177,168,255,.7)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
    h.setData(hold.map((p) => ({ time: T(p.time), value: p.value })));
    a.createPriceLine({ price: 10000, color: "rgba(255,255,255,.2)", lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false, title: "" });
    c.timeScale().fitContent();
    return () => { c.remove(); chart.current = null; };
  }, [equity, hold, height]);
  return <div ref={el} className="w-full" style={{ height }} />;
}

export function TradesChart({ candles, markers, height = 300 }: { candles: Candle[]; markers: { time: number; kind: "entry" | "exit"; side: "long" | "short"; win?: boolean }[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<any>(null);
  useResize(el, chart);
  useEffect(() => {
    if (!el.current || !candles.length) return;
    const c = createChart(el.current, { ...opts(el.current, height), handleScroll: true, handleScale: true });
    chart.current = c;
    const s = c.addCandlestickSeries({ upColor: "#2FE39A", downColor: "#FF4D6D", borderVisible: false, wickUpColor: "#2FE39A88", wickDownColor: "#FF4D6D88" });
    const p = candles[candles.length - 1].close;
    const prec = p >= 1000 ? 2 : p >= 1 ? 4 : p >= 0.01 ? 5 : 8;
    s.applyOptions({ priceFormat: { type: "price", precision: prec, minMove: 1 / 10 ** prec } });
    s.setData(candles.map((k) => ({ time: T(k.time), open: k.open, high: k.high, low: k.low, close: k.close })));
    const mk: SeriesMarker<Time>[] = markers.map((m) => ({
      time: T(m.time),
      position: m.kind === "entry" ? (m.side === "long" ? "belowBar" : "aboveBar") : m.side === "long" ? "aboveBar" : "belowBar",
      shape: m.kind === "entry" ? (m.side === "long" ? "arrowUp" : "arrowDown") : "circle",
      color: m.kind === "entry" ? "#2EF2C8" : m.win ? "#2FE39A" : "#FF4D6D",
      text: m.kind === "entry" ? (m.side === "long" ? "B" : "S") : "",
    }));
    s.setMarkers(mk.sort((a, b) => (a.time as number) - (b.time as number)));
    c.timeScale().fitContent();
    return () => { c.remove(); chart.current = null; };
  }, [candles, markers, height]);
  return <div ref={el} className="w-full" style={{ height }} />;
}
