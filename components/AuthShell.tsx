"use client";
import { cloudEnabled } from "@/lib/cloud";
import { demoAllowed } from "@/lib/auth";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Logo } from "@/components/Logo";
import { CobeGlobe } from "@/components/ui/CobeGlobe";
import { EXCHANGE_HUBS } from "@/lib/news";

const LINES = [
  ["BTC · 4H", "LONG", "Higher highs & higher lows + bullish BOS", "82%"],
  ["ETH · 1H", "WAIT", "Technicals bullish, structure bearish — conflicting", "48%"],
  ["SOL · 4H", "LONG", "Sell-side liquidity swept and reclaimed", "74%"],
  ["DOGE · 1D", "SHORT", "Bearish divergence: higher high, lower RSI", "69%"],
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState(0);
  const markers = useMemo(() => EXCHANGE_HUBS.map(([, a, b]) => ({ location: [a, b] as [number, number], size: 0.07 })), []);
  useEffect(() => {
    const t = setInterval(() => setQ((x) => (x + 1) % LINES.length), 3800);
    return () => clearInterval(t);
  }, []);
  const l = LINES[q];
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="relative flex flex-col px-6 py-8 sm:px-12">
        <Link href="/?nointro"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {!cloudEnabled && (demoAllowed
            ? <div className="mb-6 rounded-xl border border-hold/30 bg-hold/[0.07] px-3.5 py-2.5 text-[12px] leading-snug text-hold">Development demo — accounts are stored only in this browser. On the published site real accounts need the Supabase keys (Settings → System status).</div>
            : <div className="mb-6 rounded-xl border border-bear/30 bg-bear/[0.07] px-3.5 py-2.5 text-[12px] leading-snug text-bear">Sign-up is not available yet — this site's account database isn't connected.</div>)}
          {children}
        </div>
        <p className="text-center text-xs text-mute">CoinLens · designed &amp; built by Yash Prajapati</p>
      </section>
      <section className="relative hidden overflow-hidden border-l border-white/[0.06] bg-void-900 lg:block">
        <div className="bg-grid mask-radial absolute inset-0 opacity-60" />
        <div className="absolute left-1/2 top-[42%] h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-mint/10 blur-[120px]" />
        <div className="absolute left-1/2 top-[40%] aspect-square w-[78%] max-w-[560px] -translate-x-1/2 -translate-y-1/2">
          <CobeGlobe markers={markers} speed={0.004} />
        </div>
        <div className="absolute inset-x-0 bottom-0 p-12">
          <div className="label">Live engine output</div>
          <AnimatePresence mode="wait">
            <motion.div key={q} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="glass mt-3 max-w-md rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm text-white">{l[0]}</span>
                <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${l[1] === "LONG" ? "bg-bull/15 text-bull" : l[1] === "SHORT" ? "bg-bear/15 text-bear" : "bg-hold/15 text-hold"}`}>{l[1]} · {l[3]}</span>
              </div>
              <p className="mt-3 text-lg leading-snug text-white">{l[2]}</p>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>
    </main>
  );
}

export function GoogleButton({ onClick, label = "Continue with Google" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="btn-ghost h-11 w-full">
      <svg viewBox="0 0 24 24" className="h-4 w-4"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" /></svg>
      {label}
    </button>
  );
}

export function Divider({ label = "or with email" }: { label?: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-mute">
      <span className="h-px flex-1 bg-white/10" /> {label} <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}

export function FormError({ msg }: { msg: string }) {
  if (!msg) return null;
  return <p className="rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-xs text-bear">{msg}</p>;
}
