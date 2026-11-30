"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";

const LINES = [
  "initializing neural core",
  "linking 400+ markets · binance stream",
  "loading 26 trading strategies",
  "calibrating 5 signal lanes",
  "sweeping global news radar",
  "reconciling verdict engine",
];
const FLOATERS = [
  ["BTC", "RSI 58.2", 12, 18], ["ETH", "MACD ▲", 78, 14], ["SOL", "BOS ▲", 84, 62], ["XRP", "FVG 0.61", 9, 70],
  ["BNB", "OB 588.4", 22, 86], ["DOGE", "VOL 2.4×", 70, 84], ["LINK", "ADX 31", 88, 38], ["AVAX", "ST ▼", 6, 42],
] as const;

/** Cinematic boot sequence — plays once per browser session */
export function Intro({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState(0); // 0 boot · 1 reveal · 2 exit
  const [line, setLine] = useState(0);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const t: ReturnType<typeof setTimeout>[] = [];
    LINES.forEach((_, i) => t.push(setTimeout(() => setLine(i + 1), 280 + i * 360)));
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(100, ((performance.now() - start) / 2500) * 100);
      setPct(p);
      if (p < 100) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    t.push(setTimeout(() => setPhase(1), 2650));
    t.push(setTimeout(() => setPhase(2), 4300));
    t.push(setTimeout(onDone, 5150));
    return () => { t.forEach(clearTimeout); cancelAnimationFrame(raf); };
  }, [onDone]);

  const skip = () => { setPhase(2); setTimeout(onDone, 750); };

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden" aria-label="Intro">
      {/* split curtains */}
      <motion.div className="absolute inset-x-0 top-0 h-1/2 bg-void-950" animate={phase === 2 ? { y: "-100%" } : { y: 0 }} transition={{ duration: 0.8, ease: [0.7, 0, 0.2, 1] }} />
      <motion.div className="absolute inset-x-0 bottom-0 h-1/2 bg-void-950" animate={phase === 2 ? { y: "100%" } : { y: 0 }} transition={{ duration: 0.8, ease: [0.7, 0, 0.2, 1] }} />

      <motion.div className="absolute inset-0" animate={{ opacity: phase === 2 ? 0 : 1 }} transition={{ duration: 0.35 }}>
        <div className="scanlines pointer-events-none absolute inset-0 opacity-60" />
        <div className="bg-grid mask-radial absolute inset-0 opacity-50" />
        <div className="absolute left-1/2 top-1/2 h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-mint/10 blur-[90px]" />
        <div className="absolute inset-x-0 top-0 h-40 animate-scan bg-gradient-to-b from-transparent via-mint/10 to-transparent" />

        {/* floating strategy readouts */}
        {FLOATERS.map(([s, v, x, y], i) => (
          <motion.div
            key={s}
            className="absolute hidden font-mono text-[11px] text-mint/70 sm:block"
            style={{ left: `${x}%`, top: `${y}%` }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: phase === 0 ? [0, 1, 0.55] : 0, y: 0 }}
            transition={{ delay: 0.3 + i * 0.18, duration: 1.1 }}
          >
            <span className="text-white/80">{s}</span> · {v}
          </motion.div>
        ))}

        {/* the lens */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <motion.svg width="300" height="300" viewBox="0 0 300 300" className="h-[62vmin] max-h-[340px] w-[62vmin] max-w-[340px]" animate={phase >= 1 ? { scale: 0.55, opacity: 0.35 } : { scale: 1, opacity: 1 }} transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}>
            <defs>
              <linearGradient id="ig" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#2EF2C8" />
                <stop offset="1" stopColor="#7C6CFF" />
              </linearGradient>
            </defs>
            <motion.circle cx="150" cy="150" r="130" stroke="url(#ig)" strokeWidth="1.5" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: "easeInOut" }} />
            <motion.circle cx="150" cy="150" r="104" stroke="#2EF2C8" strokeOpacity=".35" strokeWidth="1" strokeDasharray="3 7" fill="none" initial={{ rotate: 0 }} animate={{ rotate: 360 }} transition={{ duration: 14, repeat: Infinity, ease: "linear" }} style={{ originX: "150px", originY: "150px" }} />
            <motion.circle cx="150" cy="150" r="78" stroke="#7C6CFF" strokeOpacity=".5" strokeWidth="1" strokeDasharray="30 12" fill="none" initial={{ rotate: 0 }} animate={{ rotate: -360 }} transition={{ duration: 9, repeat: Infinity, ease: "linear" }} style={{ originX: "150px", originY: "150px" }} />
            {Array.from({ length: 60 }).map((_, i) => {
              const a = (i / 60) * Math.PI * 2;
              const r1 = 136, r2 = i % 5 ? 140 : 146;
              return <motion.line key={i} x1={150 + r1 * Math.cos(a)} y1={150 + r1 * Math.sin(a)} x2={150 + r2 * Math.cos(a)} y2={150 + r2 * Math.sin(a)} stroke="#8DFBE3" strokeOpacity={i / 60 <= pct / 100 ? 0.9 : 0.12} strokeWidth="1.2" />;
            })}
            {/* candles inside the lens */}
            {[[-44, 22, 18, 0], [-22, 34, 30, 1], [0, 18, 42, 1], [22, 26, 24, 0], [44, 30, 46, 1]].map(([dx, h, body, up], i) => (
              <motion.g key={i} initial={{ opacity: 0, scaleY: 0 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ delay: 0.6 + i * 0.12, duration: 0.5 }} style={{ originX: `${150 + dx}px`, originY: "150px" }}>
                <line x1={150 + dx} x2={150 + dx} y1={150 - body / 2 - 10} y2={150 + body / 2 + 10} stroke="#dffcf5" strokeOpacity=".7" />
                <rect x={150 + dx - 6} y={150 - body / 2 + (up ? -h / 6 : h / 6)} width="12" height={body} rx="2" fill={up ? "#2EF2C8" : "#FF4D6D"} />
              </motion.g>
            ))}
            <motion.line x1="30" x2="270" y1="150" y2="150" stroke="#2EF2C8" strokeWidth="1" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.8, 0], y1: [80, 220, 150], y2: [80, 220, 150] }} transition={{ duration: 2.2, repeat: Infinity }} />
          </motion.svg>
        </div>

        {/* wordmark reveal */}
        <AnimatePresence>
          {phase >= 1 && (
            <motion.div className="absolute inset-0 grid place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="flex flex-col items-center text-center">
                <motion.div initial={{ scale: 0.6, opacity: 0, filter: "blur(12px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>
                  <LogoMark className="h-16 w-16" />
                </motion.div>
                <motion.h1
                  data-text="CoinLens"
                  className="glitch mt-4 text-5xl font-semibold tracking-tight text-white sm:text-7xl"
                  initial={{ letterSpacing: "0.6em", opacity: 0 }}
                  animate={{ letterSpacing: "-0.02em", opacity: 1 }}
                  transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }}
                >
                  CoinLens
                </motion.h1>
                <motion.p className="mt-3 font-mono text-xs uppercase tracking-[0.4em] text-mint glow-mint" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
                  AI that reads the market
                </motion.p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* boot log */}
        <div className="absolute bottom-8 left-5 right-5 font-mono text-[11px] sm:bottom-10 sm:left-10 sm:right-auto sm:w-[420px]">
          {LINES.slice(0, line).map((l, i) => (
            <motion.div key={l} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 py-0.5 text-white/70">
              <span className="text-mint">›</span>
              <span>{l}</span>
              <span className="ml-auto text-mint/80">{i < line - 1 || pct >= 100 ? "ok" : <span className="animate-blink">▍</span>}</span>
            </motion.div>
          ))}
          <div className="mt-3 flex items-center gap-3">
            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-mint to-iris" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-10 text-right text-white/80">{Math.round(pct)}%</span>
          </div>
        </div>

        <div className="absolute right-5 top-5 flex items-center gap-3 sm:right-8 sm:top-7">
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.3em] text-mute sm:inline">CoinLens · v1.0</span>
          <button onClick={skip} className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white/80 transition hover:border-mint/50 hover:text-white">
            Skip ›
          </button>
        </div>
      </motion.div>
    </div>
  );
}
