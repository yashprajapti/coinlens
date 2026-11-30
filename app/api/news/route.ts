import { NextResponse } from "next/server";
import { SAMPLE_NEWS } from "@/lib/sample-news";
import type { RawNews } from "@/lib/news";

export const runtime = "nodejs";
export const revalidate = 0;

const FEEDS: [string, string, "crypto" | "macro" | "geopolitical"][] = [
  ["CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/", "crypto"],
  ["Cointelegraph", "https://cointelegraph.com/rss", "crypto"],
  ["Decrypt", "https://decrypt.co/feed", "crypto"],
  ["The Block", "https://www.theblock.co/rss.xml", "crypto"],
  ["CryptoSlate", "https://cryptoslate.com/feed/", "crypto"],
  ["Bitcoin Magazine", "https://bitcoinmagazine.com/.rss/full/", "crypto"],
  ["The Defiant", "https://thedefiant.io/api/feed", "crypto"],
  ["CryptoPotato", "https://cryptopotato.com/feed/", "crypto"],
  ["U.Today", "https://u.today/rss", "crypto"],
  ["CNBC Economy", "https://www.cnbc.com/id/20910258/device/rss/rss.html", "macro"],
  ["CNBC Markets", "https://www.cnbc.com/id/10000664/device/rss/rss.html", "macro"],
  ["MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_topstories", "macro"],
  ["Investing.com", "https://www.investing.com/rss/news_14.rss", "macro"],
  ["BBC World", "https://feeds.bbci.co.uk/news/world/rss.xml", "geopolitical"],
  ["Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml", "geopolitical"],
  ["The Guardian", "https://www.theguardian.com/world/rss", "geopolitical"],
  ["NYT World", "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", "geopolitical"],
  // Asia
  ["Nikkei Asia", "https://asia.nikkei.com/rss/feed/nar", "macro"],
  ["SCMP", "https://www.scmp.com/rss/91/feed", "geopolitical"],
  ["Economic Times", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", "macro"],
  ["ET Crypto", "https://economictimes.indiatimes.com/markets/cryptocurrency/rssfeeds/82519373.cms", "crypto"],
  ["The Hindu Business", "https://www.thehindubusinessline.com/markets/feeder/default.rss", "macro"],
  ["CoinDesk Asia", "https://www.coindesk.com/arc/outboundfeeds/rss/?outputType=xml&_website=coindesk&tag=asia", "crypto"],
  // Europe / Middle East
  ["DW Business", "https://rss.dw.com/rdf/rss-en-bus", "macro"],
  ["Euronews Business", "https://www.euronews.com/rss?level=vertical&name=business", "macro"],
  ["France 24", "https://www.france24.com/en/rss", "geopolitical"],
  ["Arab News", "https://www.arabnews.com/cat/2/rss.xml", "geopolitical"],
];

let memo: { at: number; data: { items: RawNews[]; source: "live" | "demo" } } | null = null;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#8217;|&rsquo;/g, "’").replace(/&#8216;|&lsquo;/g, "‘").replace(/&#8220;|&ldquo;/g, "“").replace(/&#8221;|&rdquo;/g, "”").replace(/&#8211;|&ndash;/g, "–").replace(/&#8212;|&mdash;/g, "—")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const tag = (block: string, name: string) => block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "";

async function feed(source: string, url: string, kind: "crypto" | "macro" | "geopolitical"): Promise<RawNews[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 CoinLens/1.0 (+news aggregator)", accept: "application/rss+xml, application/xml, text/xml" }, cache: "no-store" });
    if (!r.ok) return [];
    const xml = await r.text();
    const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
    return blocks.slice(0, kind === "crypto" ? 25 : 18).map((b) => {
      const link = decode(tag(b, "link")) || b.match(/<link[^>]*href="([^"]+)"/i)?.[1] || "";
      const date = tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date");
      const ts = Date.parse(decode(date));
      return { source, kind, title: decode(tag(b, "title")), link, summary: decode(tag(b, "description") || tag(b, "summary") || "").slice(0, 320), published: Number.isFinite(ts) ? ts : Date.now() };
    }).filter((x) => x.title && x.published <= Date.now() + 3.6e6);
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

export async function GET() {
  if (memo && Date.now() - memo.at < 180_000) return NextResponse.json(memo.data);
  const all = (await Promise.all(FEEDS.map(([s, u, k]) => feed(s, u, k)))).flat();
  const fresh = all.filter((x) => Date.now() - x.published < 5 * 86400e3).sort((a, b) => b.published - a.published).slice(0, 260);
  const data = fresh.length >= 5 ? { items: fresh, source: "live" as const } : { items: SAMPLE_NEWS(), source: "demo" as const };
  memo = { at: Date.now(), data };
  return NextResponse.json(data, { headers: { "cache-control": "public, s-maxage=180, stale-while-revalidate=600" } });
}
