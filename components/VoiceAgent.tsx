"use client";

/**
 * CoinLens voice agent — available on every terminal page.
 * Listens → understands where you are (chart, Earth Radar, signals…) → answers with the live engine (+ Claude when
 * a key is set) → speaks → listens again, until you say "stop / band karo / bas" or press Stop / Esc.
 * Can also navigate: "Earth Radar kholo", "BTC 4H chart", "copilot", "paper trading"…
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AudioLines, Loader2, Mic, MicOff, X } from "lucide-react";
import { answer, fuzzyCoins, type CopilotMemory } from "@/lib/copilot";
import { tagCoins } from "@/lib/news";
import { hasDevanagari, normalizeHindi, wantHindi, type Lang } from "@/lib/hinglish";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const plain = (t: string) => t.replace(/[*_`#>]/g, "").replace(/\[(.*?)\]\(.*?\)/g, "$1").replace(/\s+/g, " ").trim();
let utter: SpeechSynthesisUtterance | null = null;
function hush() {
  if (utter) { utter.onend = null; utter.onerror = null; utter = null; }
  try { window.speechSynthesis?.cancel(); } catch {}
}
function speak(text: string, hi: boolean, onEnd: () => void) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth || !text) { onEnd(); return; }
  hush();
  const u = new SpeechSynthesisUtterance(plain(text).slice(0, 900));
  const voices = synth.getVoices();
  const want = hi || hasDevanagari(text) ? ["hi-IN"] : ["en-IN", "en-GB", "en-US"];
  const v = want.map((l) => voices.find((x) => x.lang === l && /google|natural|neural/i.test(x.name)) || voices.find((x) => x.lang === l)).find(Boolean);
  if (v) u.voice = v;
  u.lang = v?.lang || (hi ? "hi-IN" : "en-IN");
  u.rate = 1.03;
  let done = false;
  const fin = () => { if (done || utter !== u) return; done = true; utter = null; onEnd(); };
  u.onend = fin; u.onerror = fin;
  utter = u;
  synth.speak(u);
}

const STOP_RE = /(^|\s)(stop|bas|band|ruk|ruko|chup|shut up|that's all|thats all|cancel|बंद|रुको|रुक|बस|चुप)(?=\s|$|[.!,?।])/i;
/** short utterances containing a stop word ("stop", "band karo", "bas", "रुको") end the session */
const isStop = (t: string) => t.trim().split(/\s+/).length <= 5 && STOP_RE.test(t.trim());
const NAV: [RegExp, string][] = [
  [/(earth radar|radar|news map|अर्थ रडार|रडार)/i, "/news"],
  [/(copilot|co-pilot|chat|कोपायलट)/i, "/copilot"],
  [/(signal|scanner|सिग्नल)/i, "/signals"],
  [/(paper trad|portfolio|पेपर)/i, "/portfolio"],
  [/(live proof|proof|track record|प्रूफ)/i, "/proof"],
  [/(live result|results|रिजल्ट)/i, "/results"],
  [/(strateg|स्ट्रैटेजी)/i, "/strategies"],
  [/(journal|जर्नल)/i, "/journal"],
  [/(market|मार्केट्स)/i, "/markets"],
  [/(setting|सेटिंग)/i, "/settings"],
  [/(dashboard|overview|home|डैशबोर्ड)/i, "/dashboard"],
];
const PAGE_NAME: Record<string, string> = { "/dashboard": "Overview dashboard", "/news": "Earth Radar (global news map)", "/copilot": "AI copilot", "/signals": "Signal scanner", "/portfolio": "Paper trading", "/proof": "Live proof (forward test)", "/strategies": "Strategy builder", "/journal": "Trading journal", "/markets": "Markets list", "/settings": "Settings" };

export function VoiceAgent() {
  const { settings, balance, remaining, consume } = useApp();
  const path = usePathname(), qs = useSearchParams(), router = useRouter();
  const [on, setOn] = useState(false);
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [lang, setLang] = useState<Lang>("auto");
  const [ok, setOk] = useState(false);
  const live = useRef(false), session = useRef(0), rec = useRef<any>(null), timer = useRef<any>(null);
  const memory = useRef<CopilotMemory | undefined>(undefined);
  const ctx = useRef({ path, sym: "", tf: "" });
  const coinPage = path.startsWith("/coin/");
  ctx.current = { path, sym: coinPage ? decodeURIComponent(path.split("/")[2] || "").toUpperCase() : "", tf: qs.get("tf") || "" };

  useEffect(() => {
    setOk(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    try { const l = localStorage.getItem("coinlens:lang") as Lang | null; if (l) setLang(l); } catch {}
  }, []);

  const kill = () => {
    const r = rec.current; rec.current = null;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (r) { r.onresult = null; r.onend = null; r.onerror = null; try { r.abort(); } catch {} try { r.stop(); } catch {} }
  };
  const stop = () => { session.current++; live.current = false; kill(); hush(); setOn(false); setPhase("idle"); setHeard(""); };
  const listen = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR || !live.current) return;
    const my = session.current;
    kill();
    const r = new SR();
    r.lang = lang === "en" ? "en-IN" : "hi-IN";
    r.interimResults = true; r.continuous = false;
    let fin = "", last = "";
    r.onresult = (e: any) => {
      if (my !== session.current) return;
      const t = Array.from(e.results).map((x: any) => x[0].transcript).join(" ");
      last = t; setHeard(t);
      if (e.results[e.results.length - 1].isFinal) fin = t;
    };
    r.onend = () => {
      if (my !== session.current || !live.current) return;
      rec.current = null;
      const said = (fin || last).trim();
      if (said) handle(said, my);
      else timer.current = setTimeout(() => { if (my === session.current && live.current) listen(); }, 300);
    };
    r.onerror = (e: any) => { if (e?.error === "not-allowed" || e?.error === "service-not-allowed") { setReply("Microphone permission is blocked — allow it in the browser's address bar."); stop(); } };
    rec.current = r; setHeard(""); setPhase("listening");
    try { r.start(); } catch {}
  };
  const say = (text: string, hi: boolean, my: number) => {
    if (my !== session.current || !live.current) return;
    setReply(text); setPhase("speaking");
    speak(text, hi, () => { if (my === session.current && live.current) listen(); });
  };

  const handle = async (raw: string, my: number) => {
    const norm = normalizeHindi(raw).toLowerCase().trim();
    const hi = wantHindi(lang, raw);
    if (isStop(norm) || isStop(raw)) { speak(hi ? "ठीक है, बंद कर रहा हूँ।" : "Okay, stopping.", hi, () => {}); stop(); return; }
    // navigation: "open X" / "X kholo" / "go to X" — or "BTC 4h chart"
    if (/(open|kholo|khol|go to|le chalo|dikhao|चलो|खोलो|दिखाओ)/i.test(norm) || /\bchart\b|चार्ट/i.test(norm)) {
      const coins = [...tagCoins(raw), ...fuzzyCoins(raw)];
      if (coins[0] && /chart|चार्ट|kholo|open|dikhao|खोलो|दिखाओ/i.test(norm)) {
        const tf = norm.match(/\b(5m|15m|30m|1h|2h|4h|6h|12h|1d)\b/)?.[1] || (/(\b4 ?h|4 घंटे|four hour)/i.test(norm) ? "4h" : /(\b1 ?h|1 घंटे|hourly)/i.test(norm) ? "1h" : /(daily|1 ?d|डेली)/i.test(norm) ? "1d" : "");
        router.push(`/coin/${coins[0]}${tf ? `?tf=${tf}` : ""}`);
        say(hi ? `${coins[0]} का चार्ट खोल रहा हूँ।` : `Opening the ${coins[0]} chart.`, hi, my); return;
      }
      const nav = NAV.find(([re]) => re.test(norm) || re.test(raw));
      if (nav) { router.push(nav[1]); say(hi ? "खोल रहा हूँ।" : `Opening ${PAGE_NAME[nav[1]] ?? "it"}.`, hi, my); return; }
    }
    if (Number.isFinite(remaining("chats")) && remaining("chats") <= 0) { say(hi ? "आज के copilot मैसेज खत्म हो गए हैं।" : "You've used today's copilot messages.", hi, my); return; }
    consume("chats");
    setPhase("thinking");
    // page awareness: on a coin chart, questions without a coin are about that coin
    const { sym, tf, path: p } = ctx.current;
    let q = raw;
    if (sym && !tagCoins(raw).length && !fuzzyCoins(raw).length && !/\b[A-Z]{2,6}\b/.test(raw)) q = `${sym} ${tf} ${raw}`;
    try {
      const a = await answer(q, { defaultTf: (tf || settings.defaultTf) as any, balance, riskPct: settings.riskPct, memory: memory.current, lang, risk: settings.risk });
      if (my !== session.current) return;
      memory.current = a.memory;
      let spoken = a.speech || a.text.split("\n").slice(0, 2).join(". ");
      try {
        let claudeKey: string | undefined; try { claudeKey = localStorage.getItem("coinlens:claudeKey") || undefined; } catch {}
        const page = sym ? `${sym} ${tf || settings.defaultTf} chart` : PAGE_NAME[p] ?? p;
        const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, facts: a.facts, key: settings.geminiKey || undefined, claudeKey, lang: a.hi ? "hi" : lang === "en" ? "en" : undefined, voice: true, page }) });
        const j = await r.json().catch(() => ({}));
        if (j.text) spoken = j.text;
      } catch {}
      say(spoken, a.hi, my);
    } catch (e: any) {
      say(hi ? "अभी live data नहीं मिल रहा, थोड़ी देर में फिर पूछिए।" : `I couldn't reach live data right now. ${e?.message ? "" : ""}Try again in a moment.`, hi, my);
    }
  };

  const start = () => {
    session.current++; hush(); live.current = true; setOn(true); setReply("");
    listen();
  };
  // Esc stops; leaving the terminal stops; never auto-starts on page load
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && live.current) stop(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { session.current++; live.current = false; kill(); hush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ok || path === "/copilot") return null;
  const hiUi = lang !== "en";
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2">
      <AnimatePresence>
        {on && (
          <motion.div initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="w-[min(340px,calc(100vw-2.5rem))] rounded-2xl border border-white/[0.1] bg-void-900/95 p-4 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-mint">CoinLens voice · {coinPage ? `${ctx.current.sym} ${ctx.current.tf || ""}` : PAGE_NAME[path] ?? "terminal"}</span>
              <button onClick={stop} className="flex items-center gap-1 rounded-md bg-bear/15 px-2 py-0.5 text-[11px] font-semibold text-bear hover:bg-bear/25" aria-label="Stop voice"><X size={12} /> {hiUi ? "बंद" : "Stop"}</button>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <span className="relative grid h-10 w-10 shrink-0 place-items-center">
                {phase === "listening" && <span className="absolute inset-0 animate-ping rounded-full bg-mint/25" />}
                {phase === "speaking" && <span className="absolute inset-0 animate-pulse rounded-full bg-iris/30" />}
                <span className="relative grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-mint to-iris text-void-950">{phase === "thinking" ? <Loader2 size={16} className="animate-spin" /> : phase === "speaking" ? <AudioLines size={16} /> : <Mic size={16} />}</span>
              </span>
              <div className="min-w-0 text-[13px] text-white/90">
                {phase === "listening" ? (heard || (hiUi ? "बोलिए… जैसे “BTC का setup?”, “Earth Radar खोलो”, “बंद करो”" : "Listening… try “BTC setup?”, “open Earth Radar”, “stop”")) : phase === "thinking" ? (hiUi ? "इंजन चल रहा है…" : "Running the engine…") : phase === "speaking" ? (hiUi ? "बोल रहा हूँ — रोकने के लिए “बंद” या Stop" : "Speaking — say “stop” or press Stop") : "…"}
              </div>
            </div>
            {reply && <p className="mt-3 max-h-40 overflow-y-auto rounded-xl bg-white/[0.04] p-2.5 text-[12.5px] leading-relaxed text-white/80">{plain(reply)}</p>}
          </motion.div>
        )}
      </AnimatePresence>
      <button onClick={() => (on ? stop() : start())} title={on ? "Stop voice (Esc)" : "Talk to CoinLens"} aria-label={on ? "Stop voice agent" : "Start voice agent"}
        className={cn("grid h-14 w-14 place-items-center rounded-full shadow-[0_8px_30px_rgba(52,245,197,0.25)] transition", on ? "bg-bear text-white hover:bg-bear/90" : "bg-gradient-to-br from-mint to-iris text-void-950 hover:scale-105")}>
        {on ? <MicOff size={22} /> : <Mic size={22} />}
      </button>
    </div>
  );
}
