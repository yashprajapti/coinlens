import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Proxy for Delta Exchange public market data (India first, then global). Avoids browser CORS limits. */
const BASES = ["https://api.india.delta.exchange", "https://api.delta.exchange"];
const memo = new Map<string, { at: number; body: any }>();

async function get(path: string) {
  let last: unknown;
  for (const b of BASES) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await fetch(b + path, { signal: ctl.signal, headers: { accept: "application/json", "user-agent": "CoinLens/1.0" }, cache: "no-store" });
      if (!r.ok) throw new Error(`${r.status}`);
      const j = await r.json();
      if (j && j.success === false) throw new Error(JSON.stringify(j.error || "delta error"));
      return j;
    } catch (e) {
      last = e;
    } finally {
      clearTimeout(t);
    }
  }
  throw last;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");
  try {
    let path = "";
    let ttl = 3000;
    if (kind === "tickers") { path = "/v2/tickers?contract_types=perpetual_futures"; ttl = 3000; }
    else if (kind === "candles") {
      const symbol = (u.searchParams.get("symbol") || "BTCUSD").replace(/[^A-Z0-9_]/gi, "").toUpperCase();
      const resolution = (u.searchParams.get("resolution") || "1h").replace(/[^0-9a-z]/gi, "");
      const start = Number(u.searchParams.get("start")) || Math.floor(Date.now() / 1000) - 86400 * 7;
      const end = Number(u.searchParams.get("end")) || Math.floor(Date.now() / 1000);
      path = `/v2/history/candles?symbol=${symbol}&resolution=${resolution}&start=${start}&end=${end}`;
      ttl = end - start < 3600 ? 2500 : 15000;
    } else return NextResponse.json({ success: false, error: "unknown kind" }, { status: 400 });
    const hit = memo.get(path);
    if (hit && Date.now() - hit.at < ttl) return NextResponse.json(hit.body);
    const body = await get(path);
    memo.set(path, { at: Date.now(), body });
    if (memo.size > 300) memo.delete(memo.keys().next().value as string);
    return NextResponse.json(body);
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 502 });
  }
}
