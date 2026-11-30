"use client";

import { useEffect } from "react";
import { LogoMark } from "@/components/Logo";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.warn("[CoinLens] recovered from:", error?.message); }, [error]);
  return (
    <main className="grid min-h-[70vh] place-items-center px-4 text-center">
      <div className="max-w-sm">
        <LogoMark className="mx-auto h-12 w-12" />
        <h1 className="mt-5 text-xl font-semibold text-white">Something hiccupped</h1>
        <p className="mt-2 text-sm text-mute">A market feed returned something unexpected. Your data is safe — reload this view to continue.</p>
        <div className="mt-6 flex justify-center gap-2">
          <button onClick={() => reset()} className="btn-primary">Reload view</button>
          <a href="/dashboard" className="btn-ghost">Go to overview</a>
        </div>
      </div>
    </main>
  );
}
