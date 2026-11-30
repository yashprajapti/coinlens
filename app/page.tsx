"use client";

import { useCallback, useEffect, useState } from "react";
import { Intro } from "@/components/landing/Intro";
import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { Cta, Engine, Faq, Features, Footer, Pricing, Proof, RadarSection, Strategies } from "@/components/landing/Sections";

export default function Home() {
  const [intro, setIntro] = useState<boolean | null>(null);
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("coinlens:intro") === "1" || new URLSearchParams(location.search).has("nointro");
    } catch {}
    setIntro(!seen);
  }, []);
  const done = useCallback(() => {
    try { sessionStorage.setItem("coinlens:intro", "1"); } catch {}
    setIntro(false);
  }, []);

  return (
    <main className="relative overflow-x-hidden">
      {intro === null && <div className="fixed inset-0 z-[100] bg-void-950" />}
      {intro && <Intro onDone={done} />}
      <Navbar />
      <Hero />
      <Engine />
      <Proof />
      <Features />
      <RadarSection />
      <Strategies />
      <Pricing />
      <Faq />
      <Cta />
      <Footer />
    </main>
  );
}
