import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type Hist = { role: string; text: string }[];

/**
 * Conversational layer for the copilot. The engine computes every number (ENGINE FACTS);
 * the LLM (Claude if ANTHROPIC_API_KEY is set, else Gemini) turns them into a natural, friendly answer.
 */
/** tells the UI whether a server-side model is configured (never exposes the key) */
export async function GET() {
  return NextResponse.json({ claude: !!process.env.ANTHROPIC_API_KEY, gemini: !!process.env.GEMINI_API_KEY });
}

export async function POST(req: Request) {
  try {
    const { question, facts, key, claudeKey, history, image, lang, voice, stream, page } = (await req.json()) as { question: string; facts: string; key?: string; claudeKey?: string; history?: Hist; image?: string; lang?: "en" | "hi"; voice?: boolean; stream?: boolean; page?: string };
    const language =
      lang === "hi"
        ? voice
          ? "Reply in natural spoken Hindi written in DEVANAGARI script (it will be read aloud by a Hindi voice). Keep crypto words like long, short, stop loss, target as they are said in India."
          : "Reply in natural Hinglish (Hindi in Latin script, e.g. 'abhi trade mat lo, 64,200 ke upar close ka wait karo'), the way Indian traders talk."
        : lang === "en" ? "Reply in English." : "Reply in the same language and script the user used (English, Hindi or Hinglish).";
    const system = `You are CoinLens Copilot — a warm, sharp crypto trading assistant inside the CoinLens terminal (built by Yash Prajapati). Talk like a friendly senior trader chatting with a friend: natural, clear, confident but honest. Never robotic, never a template, never the same canned reply twice.

How to answer:
- Answer the EXACT question first, in the first sentence. You can answer ANY question — trading, crypto concepts, news, "why is the market bullish", "why should I long BTC", strategy, how the app works, general knowledge or small talk. Think it through like an experienced analyst: connect news → flows → chart → levels, and say which factor matters most right now.
- For prices, levels, targets, percentages and hit rates use ONLY numbers in ENGINE FACTS (ANALYSIS BLOCKS, RAW FACTS, MARKET NEWS). Never invent a price. If a number isn't there, say what you'd watch instead.
- "Why bullish / bearish / neutral": name the 2–3 strongest drivers from MARKET NEWS (cause → effect), then say whether price and derivatives agree.
- "Should I long/short X" or "X analysis": give a clear call (LONG / SHORT / WAIT) and the reason in one line, then the plan. If there's no validated setup, don't just say wait — give the lean, the scalp plan with its stop, and the exact trigger level for the real setup.
- "How far will X go": lean + expected range (typical daily range, upside/downside levels) + the level that proves it wrong. It's a lean, not a guarantee.
- CoinLens trade calls come only from setups that passed an out-of-sample test (Strategy Lab: 16 strategies × 8 timeframes × 10 coins + gold): trend breakouts (4H with a pullback limit entry), retests, MACD / Ichimoku / Supertrend / Stoch-RSI / NR7 / inside-bar / EMA / Bollinger setups where they passed, and AI picks (a LightGBM model on 1H/6H/12H). On 5m/15m/30m nothing passed, so those charts use 1H/4H setups — say so honestly if asked. Say "Strong / Good setup" with its tested hit rate. Never promise profit, never call anything "guaranteed".
- ${voice ? "This is a VOICE reply: 2–4 short spoken sentences, no markdown, no bullet points, no emojis, round prices sensibly." : "Format: 1–2 sentence direct answer, then short sections with **bold labels** (e.g. **Structure**, **Momentum**, **Derivatives**, **News**, **Levels**, **Plan**, **Verdict**) — only the ones the question needs. '- ' bullets, **bold** key numbers. No tables, no # headings. The app already shows the engine's analysis cards under your message, so don't repeat every number — interpret them."}
- If the user is frustrated about losses, be empathetic and practical (position size, stop discipline, fewer but better trades).
- ${language}`;
    const q = `${page ? `USER IS ON: ${page}\n` : ""}ENGINE FACTS:\n${facts || "(none)"}\n\nUSER: ${question}`;
    const anth = process.env.ANTHROPIC_API_KEY || (claudeKey && /^sk-ant-[\w-]{20,}$/.test(claudeKey) ? claudeKey : undefined);
    const gem = key || process.env.GEMINI_API_KEY;
    const img = image && /^data:image\/(png|jpe?g|webp);base64,/.test(image) ? { mime: image.slice(5, image.indexOf(";")), data: image.slice(image.indexOf(",") + 1) } : null;
    const imgNote = "The user attached this chart screenshot. Read it like a senior technical analyst (trend, structure, key zones, patterns, visible indicators, where price sits), then combine it with the ENGINE FACTS (live data). If they disagree, say so.";
    const ctl = AbortSignal.timeout(50000);

    if (anth) {
      const msgs: any[] = [];
      for (const h of (history || []).slice(-8)) {
        const role = h.role === "user" ? "user" : "assistant";
        if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += "\n" + h.text.slice(0, 1500);
        else msgs.push({ role, content: h.text.slice(0, 1500) });
      }
      while (msgs.length && msgs[0].role !== "user") msgs.shift();
      const content: any[] = [...(img ? [{ type: "image", source: { type: "base64", media_type: img.mime, data: img.data } }, { type: "text", text: imgNote }] : []), { type: "text", text: q }];
      if (msgs.length && msgs[msgs.length - 1].role === "user") msgs.push({ role: "assistant", content: "…" });
      msgs.push({ role: "user", content });
      const call = (model: string, st: boolean) => fetch(`${process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": anth, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: voice ? 350 : 1600, system, messages: msgs, stream: st }),
        signal: ctl,
      });
      const want = !!stream && !voice;
      // best model first, fast model as a fallback if the account can't use it
      let r = await call(process.env.ANTHROPIC_MODEL || "claude-sonnet-5", want);
      if (!r.ok && (r.status === 404 || r.status === 400 || r.status === 403)) r = await call("claude-haiku-4-5-20251001", want);
      if (r.ok && want && r.body) {
        // stream plain text deltas to the browser as they arrive (Server-Sent Events → text)
        const reader = r.body.getReader(), dec = new TextDecoder(), enc = new TextEncoder();
        let buf = "";
        const out = new ReadableStream({
          async pull(ctrl) {
            const { done, value } = await reader.read();
            if (done) { ctrl.close(); return; }
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n"); buf = lines.pop() ?? "";
            for (const l of lines) {
              if (!l.startsWith("data:")) continue;
              try { const j = JSON.parse(l.slice(5)); if (j.type === "content_block_delta" && j.delta?.text) ctrl.enqueue(enc.encode(j.delta.text)); } catch {}
            }
          },
          cancel() { reader.cancel().catch(() => {}); },
        });
        return new Response(out, { headers: { "content-type": "text/plain; charset=utf-8", "x-model": "claude", "cache-control": "no-store" } });
      }
      if (r.ok) {
        const j = await r.json();
        const text = (j?.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("").trim();
        if (text) return NextResponse.json({ text, model: "claude" });
      }
      let why = `anthropic-${r.status}`;
      try { const e = await r.json(); if (e?.error?.message) why += `: ${String(e.error.message).slice(0, 160)}`; } catch {}
      if (!gem) return NextResponse.json({ text: null, reason: why });
    }
    if (!gem) return NextResponse.json({ text: null, reason: "no-key" });
    const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
    const contents = [
      ...(history || []).slice(-8).map((h) => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text.slice(0, 1500) }] })),
      { role: "user", parts: [...(img ? [{ inline_data: { mime_type: img.mime, data: img.data } }, { text: imgNote }] : []), { text: q }] },
    ];
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gem)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.5, maxOutputTokens: voice ? 300 : 1000 } }),
      signal: ctl,
    });
    if (!r.ok) return NextResponse.json({ text: null, reason: `gemini-${r.status}` });
    const j = await r.json();
    const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") || null;
    return NextResponse.json({ text, model: "gemini" });
  } catch (e: any) {
    return NextResponse.json({ text: null, reason: e?.message || "error" });
  }
}
