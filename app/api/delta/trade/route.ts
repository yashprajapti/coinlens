import { NextResponse } from "next/server";
import crypto from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1", "sin1"];

/**
 * Delta Exchange (India) one-click trading. The user's API key/secret stay in THEIR browser and are sent
 * per request over HTTPS; this route only signs and forwards — nothing is stored or logged.
 * Use a key WITHOUT withdrawal permission. Testnet is the default.
 */
const BASE = process.env.DELTA_TEST_BASE // test hook only
  ? ({ live: process.env.DELTA_TEST_BASE, testnet: process.env.DELTA_TEST_BASE } as const)
  : ({ live: "https://api.india.delta.exchange", testnet: "https://cdn-ind.testnet.deltaex.org" } as const);

async function call(env: "live" | "testnet", key: string, secret: string, method: "GET" | "POST", path: string, body?: any, query = "") {
  const ts = Math.floor(Date.now() / 1000).toString();
  const payload = body ? JSON.stringify(body) : "";
  const sig = crypto.createHmac("sha256", secret).update(method + ts + path + query + payload).digest("hex");
  const r = await fetch(BASE[env] + path + query, {
    method,
    headers: { "api-key": key, timestamp: ts, signature: sig, "User-Agent": "coinlens-node", "Content-Type": "application/json", Accept: "application/json" },
    body: payload || undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.success === false) throw new Error(j?.error?.code ? `${j.error.code}${j.error.context ? " " + JSON.stringify(j.error.context) : ""}` : `Delta HTTP ${r.status}`);
  return j.result ?? j;
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const env: "live" | "testnet" = b.env === "live" ? "live" : "testnet";
    const { key, secret } = b as { key?: string; secret?: string };
    if (!key || !secret) return NextResponse.json({ ok: false, error: "Add your Delta API key and secret in Settings → Trading & risk." }, { status: 400 });

    if (b.action === "balance") {
      const bal = await call(env, key, secret, "GET", "/v2/wallet/balances");
      const rows = (Array.isArray(bal) ? bal : []).filter((x: any) => +x.balance > 0).map((x: any) => ({ asset: x.asset_symbol, balance: +x.balance, available: +x.available_balance }));
      return NextResponse.json({ ok: true, env, balances: rows });
    }

    if (b.action === "order") {
      const o = b.order as { symbol: string; side: "LONG" | "SHORT"; qty: number; stop: number; tp1?: number; tp2?: number; leverage?: number };
      if (!o?.symbol || !(o.qty > 0) || !(o.stop > 0)) return NextResponse.json({ ok: false, error: "Symbol, size and stop-loss are required." }, { status: 400 });
      const pubBase = BASE[env];
      const pr = await fetch(`${pubBase}/v2/products/${o.symbol.toUpperCase()}USD`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((x) => x.json());
      const p = pr?.result;
      if (!p?.id) return NextResponse.json({ ok: false, error: `${o.symbol}USD perpetual isn't listed on Delta ${env}.` }, { status: 400 });
      const cv = +p.contract_value || 1;
      const size = Math.floor(o.qty / cv);
      if (size < 1) return NextResponse.json({ ok: false, error: `Size too small: 1 contract = ${cv} ${o.symbol}. Increase capital or risk %.` }, { status: 400 });
      const side = o.side === "LONG" ? "buy" : "sell", exit = o.side === "LONG" ? "sell" : "buy";
      const steps: string[] = [];
      if (o.leverage) { try { await call(env, key, secret, "POST", `/v2/products/${p.id}/orders/leverage`, { leverage: String(o.leverage) }); steps.push(`leverage ${o.leverage}×`); } catch (e: any) { steps.push(`leverage not changed (${e.message})`); } }
      const fmt = (x: number) => String(+x.toPrecision(8));
      const main = await call(env, key, secret, "POST", "/v2/orders", {
        product_id: p.id, size, side, order_type: "market_order",
        bracket_stop_loss_price: fmt(o.stop), bracket_stop_trigger_method: "last_traded_price",
      });
      steps.push(`market ${side} ${size} contracts (#${main?.id ?? "?"}) with stop-loss ${fmt(o.stop)}`);
      const half = Math.max(1, Math.floor(size / 2)), rest = size - half;
      for (const [tp, n, name] of [[o.tp1, half, "TP1"], [o.tp2, rest, "TP2"]] as const) {
        if (!tp || n < 1) continue;
        try {
          const t = await call(env, key, secret, "POST", "/v2/orders", { product_id: p.id, size: n, side: exit, order_type: "limit_order", limit_price: fmt(tp), reduce_only: true, time_in_force: "gtc" });
          steps.push(`${name}: ${exit} ${n} @ ${fmt(tp)} (#${t?.id ?? "?"})`);
        } catch (e: any) { steps.push(`${name} not placed (${e.message}) — set it manually`); }
      }
      return NextResponse.json({ ok: true, env, contracts: size, contractValue: cv, steps });
    }
    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    const m = String(e?.message || e);
    const hint = /invalid_api_key|UnauthorizedApiAccess|Signature/i.test(m) ? " — check the key/secret and that this key is for Delta India " : /ip_not_whitelisted/i.test(m) ? " — whitelist your server IP in Delta API settings, or create the key without an IP restriction" : "";
    return NextResponse.json({ ok: false, error: m + hint }, { status: 400 });
  }
}
