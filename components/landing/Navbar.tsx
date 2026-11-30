"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const LINKS = [["Engine", "#engine"], ["Features", "#features"], ["News radar", "#radar"], ["Strategies", "#strategies"], ["Live results", "/results"], ["Pricing", "#pricing"]];

export function Navbar() {
  const { user, ready } = useApp();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 12);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-all duration-300", scrolled ? "border-b border-white/[0.06] bg-void-950/70 backdrop-blur-xl" : "bg-transparent")}>
      <div className="container-x flex h-16 items-center justify-between">
        <Link href="/" aria-label="CoinLens home"><Logo /></Link>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map(([l, h]) => (
            <a key={h} href={h} className="rounded-lg px-3 py-2 text-sm text-mute transition hover:text-white">{l}</a>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link href={ready && user ? "/dashboard" : "/login"} className="btn-ghost py-2">Log in</Link>
          <Link href="/signup" className="btn-primary py-2">Create account</Link>
        </div>
        <button className="rounded-lg p-2 text-white md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">{open ? <X size={20} /> : <Menu size={20} />}</button>
      </div>
      {open && (
        <div className="border-t border-white/5 bg-void-950/95 px-4 pb-5 pt-2 backdrop-blur-xl md:hidden">
          {LINKS.map(([l, h]) => (
            <a key={h} href={h} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2.5 text-sm text-white/80">{l}</a>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href={user ? "/dashboard" : "/login"} className="btn-ghost">Log in</Link><Link href="/signup" className="btn-primary">Create account</Link>
          </div>
        </div>
      )}
    </header>
  );
}
