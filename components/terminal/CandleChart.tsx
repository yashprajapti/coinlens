"use client";

import { useEffect, useRef } from "react";
import { ColorType, CrosshairMode, LineStyle, createChart, type IChartApi, type ISeriesApi, type IPriceLine, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import type { Candle } from "@/lib/market";
import type { Verdict } from "@/lib/engine";
import { bollinger, ema, macd, rsi } from "@/lib/indicators";

export interface Overlays { ema: boolean; bb: boolean; levels: boolean; sr: boolean; volume: boolean }
const TZ = -new Date().getTimezoneOffset() * 60; // show local time
const t = (x: number) => (x + TZ) as UTCTimestamp;

const base = (el: HTMLElement, h: number) => ({
  width: el.clientWidth,
  height: h,
  layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8391A7", fontFamily: "var(--font-geist-mono), ui-monospace, monospace", fontSize: 11 },
  grid: { vertLines: { color: "rgba(126,231,255,0.04)" }, horzLines: { color: "rgba(126,231,255,0.04)" } },
  crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "rgba(46,242,200,.35)", labelBackgroundColor: "#12B894" }, horzLine: { color: "rgba(46,242,200,.35)", labelBackgroundColor: "#12B894" } },
  rightPriceScale: { borderColor: "rgba(255,255,255,0.06)", minimumWidth: 78 },
  timeScale: { borderColor: "rgba(255,255,255,0.06)", timeVisible: true, secondsVisible: false, rightOffset: 6 },
});

const line = (vals: number[], c: Candle[]) => vals.map((v, i) => ({ time: t(c[i].time), value: v })).filter((p) => Number.isFinite(p.value));

export function CandleChart({ candles, verdict, overlays, markers = [], height = 460 }: { candles: Candle[]; verdict: Verdict | null; overlays: Overlays; markers?: SeriesMarker<Time>[]; height?: number }) {
  const mainEl = useRef<HTMLDivElement>(null);
  const rsiEl = useRef<HTMLDivElement>(null);
  const macdEl = useRef<HTMLDivElement>(null);
  const charts = useRef<IChartApi[]>([]);
  const s = useRef<{
    candle?: ISeriesApi<"Candlestick">; vol?: ISeriesApi<"Histogram">; e20?: ISeriesApi<"Line">; e50?: ISeriesApi<"Line">; e200?: ISeriesApi<"Line">;
    bbU?: ISeriesApi<"Line">; bbL?: ISeriesApi<"Line">; bbM?: ISeriesApi<"Line">; rsi?: ISeriesApi<"Line">; macd?: ISeriesApi<"Line">; sig?: ISeriesApi<"Line">; hist?: ISeriesApi<"Histogram">;
  }>({});
  const lines = useRef<IPriceLine[]>([]);
  const prev = useRef<{ len: number; first: number; last: number }>({ len: 0, first: 0, last: 0 });

  /* create charts once */
  useEffect(() => {
    if (!mainEl.current || !rsiEl.current || !macdEl.current) return;
    const main = createChart(mainEl.current, base(mainEl.current, height));
    const r = createChart(rsiEl.current, { ...base(rsiEl.current, 110), layout: { ...base(rsiEl.current, 110).layout, attributionLogo: false }, timeScale: { visible: false, borderColor: "rgba(255,255,255,0.06)", rightOffset: 6 } });
    const m = createChart(macdEl.current, { ...base(macdEl.current, 110), layout: { ...base(macdEl.current, 110).layout, attributionLogo: false }, timeScale: { visible: false, borderColor: "rgba(255,255,255,0.06)", rightOffset: 6 } });
    charts.current = [main, r, m];
    const S = s.current;
    S.candle = main.addCandlestickSeries({ upColor: "#2FE39A", downColor: "#FF4D6D", borderUpColor: "#2FE39A", borderDownColor: "#FF4D6D", wickUpColor: "#2FE39A99", wickDownColor: "#FF4D6D99", priceFormat: { type: "price", precision: 6, minMove: 0.000001 } });
    S.vol = main.addHistogramSeries({ priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    main.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const ln = (color: string, w: 1 | 2 = 1, style = LineStyle.Solid) => main.addLineSeries({ color, lineWidth: w, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null });
    S.e20 = ln("#2EF2C8");
    S.e50 = ln("#F5B84A");
    S.e200 = ln("#7C6CFF", 2);
    S.bbU = ln("rgba(141,251,227,.45)", 1, LineStyle.Dashed);
    S.bbM = ln("rgba(141,251,227,.25)", 1, LineStyle.Dotted);
    S.bbL = ln("rgba(141,251,227,.45)", 1, LineStyle.Dashed);
    S.rsi = r.addLineSeries({ color: "#B1A8FF", lineWidth: 2, priceLineVisible: false });
    [70, 30].forEach((v) => S.rsi!.createPriceLine({ price: v, color: v === 70 ? "rgba(255,77,109,.5)" : "rgba(47,227,154,.5)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "" }));
    S.hist = m.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
    S.macd = m.addLineSeries({ color: "#2EF2C8", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    S.sig = m.addLineSeries({ color: "#F5B84A", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });

    // sync the three time scales
    let syncing = false;
    charts.current.forEach((c, i) =>
      c.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (syncing || !range) return;
        syncing = true;
        charts.current.forEach((o, j) => j !== i && o.timeScale().setVisibleLogicalRange(range));
        syncing = false;
      })
    );
    const ro = new ResizeObserver(() => {
      charts.current.forEach((c, i) => {
        const el = [mainEl.current, rsiEl.current, macdEl.current][i];
        if (el) c.applyOptions({ width: el.clientWidth });
      });
    });
    ro.observe(mainEl.current);
    return () => { ro.disconnect(); charts.current.forEach((c) => c.remove()); charts.current = []; s.current = {}; prev.current = { len: 0, first: 0, last: 0 }; };
  }, [height]);

  /* data */
  useEffect(() => {
    const S = s.current;
    if (!S.candle || !candles.length) return;
    const p = prev.current;
    const last = candles[candles.length - 1];
    const incremental = p.len && p.first === candles[0].time && (candles.length === p.len || candles.length === p.len + 1);
    const close = candles.map((c) => c.close);
    const e20 = ema(close, 20), e50 = ema(close, 50), e200 = ema(close, 200);
    const bb = bollinger(close);
    const r = rsi(close);
    const md = macd(close);
    const volBar = (c: Candle) => ({ time: t(c.time), value: c.volume, color: c.close >= c.open ? "rgba(47,227,154,.28)" : "rgba(255,77,109,.28)" });
    const histBar = (v: number, i: number) => ({ time: t(candles[i].time), value: v, color: v >= 0 ? (v >= (md.hist[i - 1] ?? 0) ? "#2FE39A" : "#2FE39A77") : v <= (md.hist[i - 1] ?? 0) ? "#FF4D6D" : "#FF4D6D77" });
    const shifted = p.len > 0 && candles.length === p.len && candles[0].time > p.first && last.time > p.last && last.time - p.last < (candles[1].time - candles[0].time) * 3;
    const fullLoad = () => {
      S.candle.setData(candles.map((c) => ({ time: t(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
      S.vol!.setData(candles.map(volBar));
      S.e20!.setData(line(e20, candles)); S.e50!.setData(line(e50, candles)); S.e200!.setData(line(e200, candles));
      S.bbU!.setData(line(bb.upper, candles)); S.bbM!.setData(line(bb.mid, candles)); S.bbL!.setData(line(bb.lower, candles));
      S.rsi!.setData(line(r, candles));
      S.macd!.setData(line(md.line, candles)); S.sig!.setData(line(md.signal, candles));
      S.hist!.setData(md.hist.map((v, i) => (Number.isFinite(v) ? histBar(v, i) : null)).filter(Boolean) as any);
      const prec = last.close >= 1000 ? 2 : last.close >= 1 ? 4 : last.close >= 0.01 ? 5 : 8;
      S.candle.applyOptions({ priceFormat: { type: "price", precision: prec, minMove: 1 / 10 ** prec } });
      if (!shifted) charts.current[0]?.timeScale().setVisibleLogicalRange({ from: candles.length - 150, to: candles.length + 6 });
    };
    try {
      if (incremental) {
      const i = candles.length - 1;
      S.candle.update({ time: t(last.time), open: last.open, high: last.high, low: last.low, close: last.close });
      S.vol!.update(volBar(last));
      const up = (series: ISeriesApi<"Line"> | undefined, v: number) => Number.isFinite(v) && series?.update({ time: t(last.time), value: v });
      up(S.e20, e20[i]); up(S.e50, e50[i]); up(S.e200, e200[i]); up(S.bbU, bb.upper[i]); up(S.bbM, bb.mid[i]); up(S.bbL, bb.lower[i]); up(S.rsi, r[i]); up(S.macd, md.line[i]); up(S.sig, md.signal[i]);
      if (Number.isFinite(md.hist[i])) S.hist!.update(histBar(md.hist[i], i));
      } else fullLoad();
    } catch (e) {
      // lightweight-charts rejects out-of-order updates — rebuild instead of crashing
      try { fullLoad(); } catch { /* ignore */ }
    }
    prev.current = { len: candles.length, first: candles[0].time, last: last.time };
  }, [candles]);

  /* overlays visibility */
  useEffect(() => {
    const S = s.current;
    [S.e20, S.e50, S.e200].forEach((x) => x?.applyOptions({ visible: overlays.ema }));
    [S.bbU, S.bbM, S.bbL].forEach((x) => x?.applyOptions({ visible: overlays.bb }));
    S.vol?.applyOptions({ visible: overlays.volume });
  }, [overlays.ema, overlays.bb, overlays.volume]);

  /* verdict levels */
  useEffect(() => {
    const c = s.current.candle;
    if (!c) return;
    lines.current.forEach((l) => c.removePriceLine(l));
    lines.current = [];
    if (!verdict) return;
    const add = (price: number, color: string, title: string, style = LineStyle.Dashed, w: 1 | 2 = 1) => Number.isFinite(price) && lines.current.push(c.createPriceLine({ price, color, title, lineStyle: style, lineWidth: w, axisLabelVisible: true }));
    if (overlays.levels && verdict.levels) {
      const L = verdict.levels;
      add(L.entry, "#E6EDF7", "ENTRY", LineStyle.Solid);
      add(L.stop, "#FF4D6D", "SL", LineStyle.Solid, 2);
      add(L.tp1, "#2FE39A", "TP1");
      add(L.tp2, "#2FE39A", "TP2");
      add(L.tp3, "#2FE39A", "TP3", LineStyle.Dotted);
    } else if (overlays.levels) {
      add(verdict.triggers.longAbove, "#2FE39A", "LONG ▲", LineStyle.Dotted);
      add(verdict.triggers.shortBelow, "#FF4D6D", "SHORT ▼", LineStyle.Dotted);
    }
    if (overlays.sr) {
      verdict.support.slice(0, 2).forEach((p) => add(p, "rgba(47,227,154,.35)", "S", LineStyle.SparseDotted));
      verdict.resistance.slice(0, 2).forEach((p) => add(p, "rgba(255,77,109,.35)", "R", LineStyle.SparseDotted));
    }
  }, [verdict, overlays.levels, overlays.sr]);

  /* markers */
  useEffect(() => {
    try { s.current.candle?.setMarkers(markers.map((m) => ({ ...m, time: t(m.time as number) })).sort((a, b) => (a.time as number) - (b.time as number))); } catch { /* ignore bad marker */ }
  }, [markers]);

  return (
    <div className="w-full">
      <div ref={mainEl} className="w-full" style={{ height }} />
      <div className="mt-1 border-t border-white/[0.05] pt-1">
        <div className="label px-1 text-[9px]">RSI 14</div>
        <div ref={rsiEl} className="w-full" style={{ height: 110 }} />
      </div>
      <div className="mt-1 border-t border-white/[0.05] pt-1">
        <div className="label px-1 text-[9px]">MACD 12 · 26 · 9</div>
        <div ref={macdEl} className="w-full" style={{ height: 110 }} />
      </div>
    </div>
  );
}
