"use client";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Kind = "success" | "error" | "info";
interface T { id: number; kind: Kind; title: string; body?: string }
const listeners = new Set<(t: T) => void>();
let n = 0;
export function toast(title: string, body?: string, kind: Kind = "success") {
  const t = { id: ++n, kind, title, body };
  listeners.forEach((f) => f(t));
}

export function Toaster() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    const f = (t: T) => {
      setItems((x) => [...x.slice(-3), t]);
      setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 5200);
    };
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
      <AnimatePresence>
        {items.map((t) => {
          const I = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? TriangleAlert : Info;
          return (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} className="glass pointer-events-auto flex gap-3 rounded-xl bg-void-850/90 p-3.5 shadow-2xl shadow-black/50">
              <I size={18} className={cn("mt-0.5 shrink-0", t.kind === "success" ? "text-bull" : t.kind === "error" ? "text-bear" : "text-mint")} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white">{t.title}</div>
                {t.body && <div className="mt-0.5 text-xs text-mute">{t.body}</div>}
              </div>
              <button onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))} className="text-mute hover:text-white"><X size={14} /></button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
