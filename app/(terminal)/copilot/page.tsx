"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, AudioLines, Bot, Crown, ImagePlus, Languages, Loader2, Mic, MicOff, RotateCcw, Sparkles, Volume2, VolumeX, Wallet, X } from "lucide-react";
import { describePixels, detectPair, detectTf as detectTfText, fileToDataUrl, readChart } from "@/lib/vision";
import { getAllTickers } from "@/lib/market";
import { ActionBadge } from "@/components/terminal/Verdict";
import { openTradeTicket } from "@/components/terminal/TradeDialog";
import { CoinIcon } from "@/components/ui/CoinIcon";
import { Md } from "@/components/ui/Md";
import { answer, type CopilotCard, type CopilotMemory } from "@/lib/copilot";
import { ChatVerdict } from "@/components/terminal/ChatVerdict";
import type { ChatSection } from "@/lib/copilot";
import { NewsVerdictCard } from "@/components/terminal/NewsVerdictCard";
import type { NewsVerdict } from "@/lib/newsverdict";
import { hasDevanagari, wantHindi, type Lang } from "@/lib/hinglish";
import { useApp } from "@/lib/store";
import { cn, fmtPrice } from "@/lib/utils";

interface Msg { id: number; role: "user" | "ai"; text: string; sections?: ChatSection[]; model?: string; streaming?: boolean; offline?: string; cards?: CopilotCard[]; suggestions?: string[]; ai?: boolean; img?: string; news?: NewsVerdict; hi?: boolean }

const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} } };
const plain = (t: string) => t.replace(/[*_`#>]/g, "").replace(/\[(.*?)\]\(.*?\)/g, "$1").replace(/\s+/g, " ").trim();

/** speak with the best Indian voice available. Returns a cancel function that never fires onEnd. */
let current: SpeechSynthesisUtterance | null = null;
function speak(text: string, hi: boolean, onEnd: () => void) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth || !text) { onEnd(); return; }
  hush();
  const u = new SpeechSynthesisUtterance(plain(text));
  const voices = synth.getVoices();
  const want = hi || hasDevanagari(text) ? ["hi-IN"] : ["en-IN", "en-GB", "en-US"];
  const v = want.map((l) => voices.find((x) => x.lang === l && /google|natural|neural/i.test(x.name)) || voices.find((x) => x.lang === l)).find(Boolean);
  if (v) u.voice = v;
  u.lang = v?.lang || (hi ? "hi-IN" : "en-IN");
  u.rate = 1.02;
  let done = false;
  const fin = () => { if (done || current !== u) return; done = true; current = null; onEnd(); };
  u.onend = fin; u.onerror = fin;
  current = u;
  synth.speak(u);
}
/** stop speaking WITHOUT triggering the utterance's onEnd (so nothing restarts the mic) */
function hush() {
  if (current) { current.onend = null; current.onerror = null; current = null; }
  try { window.speechSynthesis?.cancel(); } catch {}
}
async function shrink(url: string, w = 420): Promise<string> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement("canvas"); c.width = w; c.height = Math.round((im.height / im.width) * w); c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.7)); };
    im.onerror = () => res("");
    im.src = url;
  });
}
const STARTERS = ["Should I long SOL?", "Any live setups right now?", "How is the market today?", "BTC kharidna chahiye?", "Aaj market kaisa hai?", "Position size for ETH with 500 USDT", "📷 Attach a chart screenshot"];

export default function Copilot() {
  const { user, settings, balance, consume, remaining } = useApp();
  const key = `coinlens:chat:${user?.id}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const memory = useRef<CopilotMemory | undefined>(undefined);
  const [shot, setShot] = useState<File | null>(null);
  const [shotUrl, setShotUrl] = useState<string | null>(null);
  const [stage, setStage] = useState("");
  const fileIn = useRef<HTMLInputElement>(null);
  const attach = (f: File | null | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    if (f.size > 8e6) return;
    setShot(f);
    setShotUrl(URL.createObjectURL(f));
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); attach(f); } };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  const [listening, setListening] = useState(false);
  const recog = useRef<any>(null);
  const [speechOK, setSpeechOK] = useState(false);
  useEffect(() => { setSpeechOK(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)); }, []);
  const [lang, setLangS] = useState<Lang>("auto");
  const [aiOn, setAiOn] = useState<boolean | null>(null);
  useEffect(() => { let local = false; try { local = !!localStorage.getItem("coinlens:claudeKey"); } catch {} fetch("/api/ai").then((r) => r.json()).then((j) => setAiOn(local || !!(j.claude || j.gemini))).catch(() => setAiOn(local)); }, []);
  const [readAloud, setReadAloud] = useState(false);
  useEffect(() => { const l = ls.get("coinlens:lang") as Lang | null; if (l) setLangS(l); setReadAloud(ls.get("coinlens:readAloud") === "1"); }, []);
  const setLang = (l: Lang) => { setLangS(l); ls.set("coinlens:lang", l); };

  /* ---------- voice mode: stays ON until you turn it off (listen → answer → speak → listen) ---------- */
  const [voiceOn, setVoiceOn] = useState(false);
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [heard, setHeard] = useState("");
  const vr = useRef<any>(null);
  const voiceRef = useRef(false);
  const askRef = useRef<(t: string, o?: { voice?: boolean; session?: number }) => Promise<void>>(async () => {});
  // every start/stop bumps the session; callbacks from an older session are ignored → STOP always sticks
  const session = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const killRecog = () => {
    const r = vr.current; vr.current = null;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (r) { r.onresult = null; r.onend = null; r.onerror = null; try { r.abort(); } catch {} try { r.stop(); } catch {} }
  };
  const listen = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR || !voiceRef.current) return;
    const my = session.current;
    killRecog();
    const r = new SR();
    r.lang = lang === "en" ? "en-IN" : "hi-IN";
    r.interimResults = true;
    r.continuous = false;
    let final = "", last = "";
    r.onresult = (e: any) => {
      if (my !== session.current) return;
      const t = Array.from(e.results).map((x: any) => x[0].transcript).join(" ");
      last = t; setHeard(t);
      if (e.results[e.results.length - 1].isFinal) final = t;
    };
    r.onend = () => {
      if (my !== session.current || !voiceRef.current) return;
      vr.current = null;
      const said = (final || last).trim();
      if (said) { setPhase("thinking"); askRef.current(said, { voice: true, session: my }); }
      else timer.current = setTimeout(() => { if (my === session.current && voiceRef.current) listen(); }, 300); // silence → keep listening
    };
    r.onerror = (e: any) => { if (e?.error === "not-allowed" || e?.error === "service-not-allowed") stopVoice(); };
    vr.current = r;
    setHeard("");
    setPhase("listening");
    try { r.start(); } catch {}
  };
  const startVoice = () => { session.current++; hush(); voiceRef.current = true; setVoiceOn(true); listen(); };
  const stopVoice = () => { session.current++; voiceRef.current = false; setVoiceOn(false); killRecog(); hush(); setPhase("idle"); setHeard(""); };
  useEffect(() => () => { session.current++; voiceRef.current = false; killRecog(); hush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dictate = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) { recog.current?.stop(); return; }
    const r = new SR();
    r.lang = lang === "en" ? "en-IN" : "hi-IN";
    r.interimResults = true;
    r.onresult = (e: any) => setInput(Array.from(e.results).map((x: any) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r;
    setListening(true);
    try { r.start(); } catch { setListening(false); }
  };

  useEffect(() => { try { setMsgs(JSON.parse(sessionStorage.getItem(key) || "[]")); } catch {} }, [key]);
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(msgs.slice(-40))); } catch {}
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, key]);

  const ask = async (text: string, o: { voice?: boolean; session?: number } = {}) => {
    const alive = () => !o.voice || (o.session === session.current && voiceRef.current);
    let q = text.trim();
    const file = shot;
    if ((!q && !file) || busy) { if (o.voice && alive()) listen(); return; }
    if (!consume("chats")) {
      setMsgs((m) => [...m, { id: Date.now(), role: "user", text: q }, { id: Date.now() + 1, role: "ai", text: `You've used today's copilot messages on the **${user?.plan}** plan. Upgrade for more — or come back tomorrow.` }]);
      if (o.voice) stopVoice();
      return;
    }
    setInput("");
    const history = msgs.slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "model", text: m.text }));
    let thumb: string | undefined, dataUrl: string | undefined, prefix = "";
    if (file) {
      dataUrl = await fileToDataUrl(file);
      thumb = await shrink(dataUrl);
      setShot(null); setShotUrl(null);
    }
    setMsgs((m) => [...m, { id: Date.now(), role: "user", text: q || "Analyse this chart", img: thumb }]);
    setBusy(true);
    try {
      if (file) {
        setStage("Reading your screenshot…");
        const all = await getAllTickers().catch(() => []);
        const read = await readChart(file, all.map((t) => t.symbol), (p) => setStage(`Reading your screenshot… ${Math.round(p * 100)}%`));
        setStage("Running the engine on the live chart…");
        const sym = detectPair(q, all.map((t) => t.symbol)) || read.symbol;
        const tfq = detectTfText(q) || read.tf;
        prefix = [
          `📷 **From your screenshot:** ${sym ? `detected **${sym}**` : "couldn't read the pair name"}${tfq ? ` on **${tfq.toUpperCase()}**` : ""}.`,
          read.pixels ? `On the image, ${describePixels(read.pixels)}.` : "",
          sym ? `\nHere's the live CoinLens read of that same chart:` : `\nTell me the coin (e.g. *"this is SOL 15m"*) and I'll run the full engine on it.`,
        ].filter(Boolean).join(" ");
        q = sym ? `${sym} ${tfq ?? ""} setup ${q}`.trim() : q || "what is on this chart";
      }
      const a = await answer(q, { defaultTf: settings.defaultTf, balance, riskPct: settings.riskPct, memory: memory.current, lang, risk: settings.risk });
      memory.current = a.memory;
      let text = (prefix ? prefix + "\n\n" : "") + a.text, ai = false, spoken = "", model = "", offline = "";
      const mid = Date.now() + 1;
      const base: Msg = { id: mid, role: "ai", text, sections: a.sections, cards: a.cards, suggestions: a.suggestions, ai: false, news: a.news, hi: a.hi };
      try {
        const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, facts: (prefix ? prefix + "\n" : "") + a.facts, key: settings.geminiKey || undefined, claudeKey: (() => { try { return localStorage.getItem("coinlens:claudeKey") || undefined; } catch { return undefined; } })(), history, image: dataUrl, lang: a.hi ? "hi" : lang === "en" ? "en" : undefined, voice: !!o.voice, stream: !o.voice, page: "AI copilot page" }) });
        if ((r.headers.get("content-type") || "").startsWith("text/plain") && r.body) {
          // streaming: show the answer as it is written
          model = r.headers.get("x-model") || "claude"; ai = true; text = "";
          setMsgs((m) => [...m, { ...base, text: "", ai: true, model, streaming: true }]);
          const rd = r.body.getReader(), dec = new TextDecoder();
          for (;;) {
            const { done, value } = await rd.read();
            if (done) break;
            text += dec.decode(value, { stream: true });
            const t = text;
            setMsgs((m) => m.map((x) => (x.id === mid ? { ...x, text: t } : x)));
          }
          if (!text.trim()) { text = base.text; ai = false; offline = "the AI returned an empty answer"; }
          const t = text, aiNow = ai, off = offline;
          setMsgs((m) => m.map((x) => (x.id === mid ? { ...x, text: t, ai: aiNow, streaming: false, offline: off || undefined } : x)));
        } else {
          const j = await r.json();
          if (j.text) { text = j.text; ai = true; model = j.model; if (o.voice) spoken = j.text; }
          else offline = j.reason === "no-key" ? "no AI key is set (Settings → AI copilot)" : String(j.reason || "unknown error");
          setMsgs((m) => [...m, { ...base, text, ai, model, offline: offline || undefined }]);
        }
      } catch (e: any) {
        offline = String(e?.message || "network error");
        setMsgs((m) => (m.some((x) => x.id === mid) ? m.map((x) => (x.id === mid ? { ...x, text: x.text || base.text, streaming: false } : x)) : [...m, { ...base, offline }]));
      }
      if (o.voice ? alive() : readAloud) {
        if (o.voice) setPhase("speaking");
        speak(spoken || a.speech || text.split("\n").slice(0, 3).join(". "), a.hi, () => { if (o.voice && alive()) listen(); else if (o.voice) setPhase("idle"); });
      }
    } catch (e: any) {
      setMsgs((m) => [...m, { id: Date.now() + 1, role: "ai", text: `Something went wrong: ${e?.message || e}` }]);
      if (alive() && o.voice) listen();
    }
    setBusy(false);
    setStage("");
  };

  askRef.current = ask;
  const left = remaining("chats");
  return (
    <div className="mx-auto flex h-[calc(100vh-7.5rem)] max-w-4xl flex-col">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-white"><Bot className="text-mint" /> AI copilot</h1>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex items-center rounded-lg bg-white/[0.04] p-0.5 text-[11.5px]">
            <Languages size={13} className="mx-1.5 text-mute" />
            {([["auto", "Auto"], ["hi", "हिंदी"], ["en", "English"]] as [Lang, string][]).map(([k, l]) => <button key={k} onClick={() => setLang(k)} className={cn("rounded-md px-2 py-1 transition", lang === k ? "bg-white/10 text-white" : "text-mute hover:text-white")}>{l}</button>)}
          </div>
          <button onClick={() => { setReadAloud((r) => { ls.set("coinlens:readAloud", r ? "0" : "1"); if (r) hush(); return !r; }); }} title="Read answers aloud" className={cn("chip", readAloud && "border-mint/40 text-mint")}>{readAloud ? <Volume2 size={12} /> : <VolumeX size={12} />} {readAloud ? "Aloud" : "Silent"}</button>
          <span className="chip">{Number.isFinite(left) ? `${left} messages left today` : "Unlimited messages"}</span>
          {msgs.length > 0 && <button onClick={() => { setMsgs([]); memory.current = undefined; }} className="chip hover:text-white"><RotateCcw size={12} /> New chat</button>}
        </div>
      </div>

      <div className="card flex-1 overflow-y-auto p-4 sm:p-6">
        {!msgs.length && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="relative">
              <span className="absolute inset-0 animate-pulse-ring rounded-2xl border border-mint/40" />
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-mint/20 to-iris/20 ring-1 ring-white/10"><Sparkles className="text-mint" /></div>
            </div>
            <h2 className="mt-5 text-xl font-medium text-white">Ask anything — type or talk</h2>
            <p className="mt-1 max-w-md text-sm text-mute">One complete answer every time: verdict, full plan, other timeframes, news and position size — computed live, never guessed. English, हिंदी or Hinglish. Tap the voice button and just talk.</p>
            <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
              {STARTERS.map((s) => <button key={s} onClick={() => (s.startsWith("📷") ? fileIn.current?.click() : ask(s))} className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-left text-sm text-white/80 transition hover:border-mint/30 hover:text-white">{s}</button>)}
            </div>
            {aiOn === false && !settings.geminiKey && <p className="mt-6 text-[11px] text-mute">Connect Claude in <Link href="/settings?tab=ai" className="text-mint">Settings → AI</Link> so the copilot can answer any question in natural language (or add a free Gemini key).</p>}
          </div>
        )}
        <div className="space-y-5">
          <AnimatePresence initial={false}>
            {msgs.map((m) => (
              <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("flex gap-3", m.role === "user" && "justify-end")}>
                {m.role === "ai" && <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-mint/25 to-iris/25 ring-1 ring-white/10"><Bot size={16} className="text-mint" /></div>}
                <div className={cn("text-[14px] leading-relaxed", m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-mint/15 px-4 py-2.5 text-white ring-1 ring-mint/20" : "min-w-0 flex-1 text-white/85")}>
                  {m.img && <img src={m.img} alt="chart screenshot" className="mb-2 max-h-48 rounded-lg ring-1 ring-white/10" />}
                  {m.role === "user" ? m.text : <Md text={m.text} />}
                  {m.sections && m.sections.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {m.sections.map((x) => (
                        <div key={x.title} className={cn("rounded-xl border px-3.5 py-2.5", x.title === "Verdict" ? (x.tone === "bull" ? "border-bull/40 bg-bull/[0.07]" : x.tone === "bear" ? "border-bear/40 bg-bear/[0.07]" : "border-hold/40 bg-hold/[0.07]") : "border-white/[0.07] bg-white/[0.025]")}>
                          <span className={cn("inline-block rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em]", x.tone === "bull" ? "bg-bull/10 text-bull" : x.tone === "bear" ? "bg-bear/10 text-bear" : x.tone === "info" ? "bg-[#5EC8FF]/10 text-[#5EC8FF]" : "bg-hold/10 text-hold")}>{x.title === "Verdict" ? "✦ " : ""}{x.title}</span>
                          <p className={cn("mt-1.5 text-[13px] leading-relaxed", x.title === "Verdict" ? "font-medium text-white" : "text-white/85")}>{x.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.streaming && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-mint align-middle" />}
                  {m.role === "ai" && m.ai && !m.streaming && <div className="mt-2 font-mono text-[10px] text-mute/70">✦ {m.model === "claude" ? "Claude" : m.model === "gemini" ? "Gemini" : "AI"} · numbers from the CoinLens engine</div>}
                  {m.role === "ai" && m.offline && <div className="mt-2 rounded-lg border border-hold/25 bg-hold/[0.06] px-2.5 py-1.5 font-mono text-[10.5px] text-hold">AI offline — {m.offline}. Showing the engine&apos;s built-in answer.</div>}
                  {m.news && <div className="mt-3 max-w-md"><NewsVerdictCard v={m.news} compact /></div>}
                  {m.cards && m.cards.some((c) => c.verdict) && (
                    <div className={cn("mt-3 grid gap-3", m.cards.length > 1 && "lg:grid-cols-2")}>{m.cards.filter((c) => c.verdict).map((c) => <ChatVerdict key={c.symbol + c.tf} c={c} hi={m.hi} />)}</div>
                  )}
                  {m.cards && m.cards.length > 0 && !m.cards.some((c) => c.verdict) && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {m.cards.map((c) => (
                        <div key={c.symbol + c.tf} className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                          <div className="flex items-center gap-2">
                            <CoinIcon symbol={c.symbol} size={24} />
                            <Link href={`/coin/${c.symbol}?tf=${c.tf}`} className="text-sm font-medium text-white hover:text-mint">{c.symbol} <span className="font-mono text-xs text-mute">{c.tf.toUpperCase()}</span></Link>
                            <span className="ml-auto"><ActionBadge action={c.action} size="sm" /></span>
                          </div>
                          {c.stop ? (
                            <div className="mt-2 flex items-center justify-between font-mono text-[11px]">
                              <span className="text-mute">SL <span className="text-bear">{fmtPrice(c.stop)}</span> · TP2 <span className="text-bull">{fmtPrice(c.tp2!)}</span></span>
                              <button onClick={() => openTradeTicket({ symbol: c.symbol, side: c.action as "LONG" | "SHORT", entry: c.price, stop: c.stop, tp1: c.tp1, tp2: c.tp2, tp3: c.tp3, tf: c.tf, confidence: c.confidence, source: "ai" })} className="chip hover:text-white"><Wallet size={11} /> Trade</button>
                            </div>
                          ) : (
                            <div className="mt-2 font-mono text-[11px] text-mute">${fmtPrice(c.price)} · {c.confidence}% · no trade yet</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {m.suggestions && m.suggestions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">{m.suggestions.map((s) => <button key={s} onClick={() => ask(s)} className="chip hover:border-mint/40 hover:text-white">{s}</button>)}</div>
                  )}
                  {m.role === "ai" && m.ai && <div className="mt-2 text-[10px] text-mute">live engine facts · phrased by AI</div>}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {busy && (
            <div className="flex items-center gap-3 text-sm text-mute">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-white/5"><Loader2 size={16} className="animate-spin text-mint" /></div>
              {stage || "Running the engine…"}
            </div>
          )}
          <div ref={end} />
        </div>
      </div>

      <AnimatePresence>
        {voiceOn && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="mt-3 flex items-center gap-4 rounded-2xl border border-mint/25 bg-gradient-to-r from-mint/[0.08] to-iris/[0.06] p-3">
            <button onClick={() => { if (phase === "speaking") { hush(); listen(); } }} className="relative grid h-14 w-14 shrink-0 place-items-center" aria-label="Voice">
              {phase === "listening" && <><span className="absolute inset-0 animate-ping rounded-full bg-mint/25" /><span className="absolute inset-1 animate-pulse rounded-full bg-mint/20" /></>}
              {phase === "speaking" && <span className="absolute inset-0 animate-pulse rounded-full bg-iris/30" />}
              <span className={cn("relative grid h-11 w-11 place-items-center rounded-full", phase === "thinking" ? "bg-white/10" : "bg-gradient-to-br from-mint to-iris text-void-950")}>
                {phase === "thinking" ? <Loader2 size={18} className="animate-spin text-mint" /> : phase === "speaking" ? <AudioLines size={19} /> : <Mic size={19} />}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-mint">Voice mode · {lang === "en" ? "English" : "हिंदी / Hinglish"} · on</div>
              <div className="mt-0.5 truncate text-sm text-white">{phase === "listening" ? (heard || (lang === "en" ? "Listening… ask anything" : "बोलिए… जैसे “BTC लॉन्ग करूं?”")) : phase === "thinking" ? (lang === "en" ? "Running the engine…" : "इंजन चल रहा है…") : phase === "speaking" ? (lang === "en" ? "Speaking — tap the orb to interrupt" : "बोल रहा हूँ — रोकने के लिए ऑर्ब दबाइए") : "…"}</div>
            </div>
            <button onClick={stopVoice} className="chip hover:text-white"><X size={12} /> {lang === "en" ? "Stop" : "बंद करें"}</button>
          </motion.div>
        )}
      </AnimatePresence>
      {shotUrl && (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-mint/25 bg-mint/[0.05] p-2">
          <img src={shotUrl} alt="" className="h-14 rounded-lg ring-1 ring-white/10" />
          <div className="flex-1 text-xs text-white/85">Chart screenshot attached — add a note (optional) and send. I&apos;ll read the pair &amp; timeframe and analyse the live chart.</div>
          <button onClick={() => { setShot(null); setShotUrl(null); }} className="chip text-[10px]">Remove</button>
        </div>
      )}
      <form onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files?.[0]); }} onSubmit={(e) => { e.preventDefault(); ask(input); }} className="mt-3 flex items-end gap-2 rounded-2xl border border-white/10 bg-void-850 p-2 focus-within:border-mint/40">
        <input ref={fileIn} type="file" accept="image/*" className="hidden" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" onClick={() => fileIn.current?.click()} title="Attach a chart screenshot" className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 text-mute transition hover:border-mint/40 hover:text-mint"><ImagePlus size={17} /></button>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} rows={1} placeholder="e.g. SOL long karu? · बिटकॉइन का सेटअप · any live setups?" className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-sm text-white outline-none placeholder:text-mute/60" />
        {speechOK && <button type="button" onClick={() => (voiceOn ? stopVoice() : startVoice())} title="Voice mode (stays on)" className={cn("grid h-10 w-10 place-items-center rounded-xl border transition", voiceOn ? "border-mint/50 bg-mint/15 text-mint" : "border-white/10 text-mute hover:text-white")} aria-label="Voice mode">{voiceOn ? <MicOff size={17} /> : <AudioLines size={17} />}</button>}
        {speechOK && !voiceOn && <button type="button" onClick={dictate} className={cn("grid h-10 w-10 place-items-center rounded-xl border transition", listening ? "animate-pulse border-bear/50 bg-bear/15 text-bear" : "border-white/10 text-mute hover:text-white")} aria-label="Speak"><Mic size={17} /></button>}
        <button disabled={busy || (!input.trim() && !shot)} className="btn-primary h-10 w-10 p-0" aria-label="Send"><ArrowUp size={17} /></button>
      </form>
      {user?.plan === "Free" && <p className="mt-2 text-center text-[11px] text-mute"><Crown size={11} className="mr-1 inline text-hold" />Free plan: 40 messages a day · <Link href="/settings?tab=plan" className="text-mint">upgrade</Link></p>}
    </div>
  );
}
