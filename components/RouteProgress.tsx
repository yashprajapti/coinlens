"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Thin top progress bar: starts the moment an internal link is clicked, finishes when the new page renders. */
export function RouteProgress() {
  const path = usePathname(), qs = useSearchParams();
  const [w, setW] = useState(0);
  const [on, setOn] = useState(false);
  const t = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement)?.closest?.("a") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || !a.href) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
      setOn(true); setW(12);
      if (t.current) clearInterval(t.current);
      t.current = setInterval(() => setW((x) => (x < 85 ? x + (90 - x) * 0.12 : x)), 120);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  useEffect(() => {
    if (!on) return;
    if (t.current) clearInterval(t.current);
    setW(100);
    const k = setTimeout(() => { setOn(false); setW(0); }, 250);
    return () => clearTimeout(k);
  }, [path, qs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;
  return <div className="pointer-events-none fixed left-0 top-0 z-[100] h-[2px] bg-gradient-to-r from-mint to-iris shadow-[0_0_8px_#34F5C5] transition-[width] duration-200" style={{ width: `${w}%` }} />;
}
