export interface Coin {
  symbol: string; // BTC
  pair: string; // BTCUSDT (Binance)
  name: string;
  gecko: string; // CoinGecko id
  color: string;
  basePrice: number; // used only for demo data when live feeds are unreachable
  sector: "Layer 1" | "Layer 2" | "DeFi" | "Meme" | "Exchange" | "Payments" | "Infrastructure" | "AI" | "Other";
  aliases: string[];
}

export const COINS: Coin[] = [
  { symbol: "BTC", pair: "BTCUSDT", name: "Bitcoin", gecko: "bitcoin", color: "#F7931A", basePrice: 67000, sector: "Layer 1", aliases: ["bitcoin", "btc", "bitcoins"] },
  { symbol: "ETH", pair: "ETHUSDT", name: "Ethereum", gecko: "ethereum", color: "#8C8CFF", basePrice: 3400, sector: "Layer 1", aliases: ["ethereum", "eth", "ether"] },
  { symbol: "BNB", pair: "BNBUSDT", name: "BNB", gecko: "binancecoin", color: "#F3BA2F", basePrice: 590, sector: "Exchange", aliases: ["bnb", "binance coin"] },
  { symbol: "SOL", pair: "SOLUSDT", name: "Solana", gecko: "solana", color: "#14F195", basePrice: 160, sector: "Layer 1", aliases: ["solana", "sol"] },
  { symbol: "XRP", pair: "XRPUSDT", name: "XRP", gecko: "ripple", color: "#23A3E5", basePrice: 0.62, sector: "Payments", aliases: ["xrp", "ripple"] },
  { symbol: "DOGE", pair: "DOGEUSDT", name: "Dogecoin", gecko: "dogecoin", color: "#C2A633", basePrice: 0.14, sector: "Meme", aliases: ["doge", "dogecoin"] },
  { symbol: "ADA", pair: "ADAUSDT", name: "Cardano", gecko: "cardano", color: "#2A71D0", basePrice: 0.45, sector: "Layer 1", aliases: ["cardano", "ada"] },
  { symbol: "TRX", pair: "TRXUSDT", name: "TRON", gecko: "tron", color: "#FF3B4A", basePrice: 0.13, sector: "Layer 1", aliases: ["tron", "trx"] },
  { symbol: "AVAX", pair: "AVAXUSDT", name: "Avalanche", gecko: "avalanche-2", color: "#E84142", basePrice: 32, sector: "Layer 1", aliases: ["avalanche", "avax"] },
  { symbol: "LINK", pair: "LINKUSDT", name: "Chainlink", gecko: "chainlink", color: "#375BD2", basePrice: 15, sector: "Infrastructure", aliases: ["chainlink", "link"] },
  { symbol: "TON", pair: "TONUSDT", name: "Toncoin", gecko: "the-open-network", color: "#0098EA", basePrice: 6.2, sector: "Layer 1", aliases: ["toncoin", "ton", "telegram"] },
  { symbol: "DOT", pair: "DOTUSDT", name: "Polkadot", gecko: "polkadot", color: "#E6007A", basePrice: 6.5, sector: "Layer 1", aliases: ["polkadot", "dot"] },
  { symbol: "LTC", pair: "LTCUSDT", name: "Litecoin", gecko: "litecoin", color: "#A6A9AA", basePrice: 78, sector: "Payments", aliases: ["litecoin", "ltc"] },
  { symbol: "BCH", pair: "BCHUSDT", name: "Bitcoin Cash", gecko: "bitcoin-cash", color: "#8DC351", basePrice: 420, sector: "Payments", aliases: ["bitcoin cash", "bch"] },
  { symbol: "SHIB", pair: "SHIBUSDT", name: "Shiba Inu", gecko: "shiba-inu", color: "#FFA409", basePrice: 0.000019, sector: "Meme", aliases: ["shiba", "shib", "shiba inu"] },
  { symbol: "NEAR", pair: "NEARUSDT", name: "NEAR Protocol", gecko: "near", color: "#00EC97", basePrice: 5.5, sector: "AI", aliases: ["near protocol", "near"] },
  { symbol: "UNI", pair: "UNIUSDT", name: "Uniswap", gecko: "uniswap", color: "#FF007A", basePrice: 8.5, sector: "DeFi", aliases: ["uniswap", "uni"] },
  { symbol: "APT", pair: "APTUSDT", name: "Aptos", gecko: "aptos", color: "#4CD7D0", basePrice: 8.2, sector: "Layer 1", aliases: ["aptos", "apt"] },
  { symbol: "SUI", pair: "SUIUSDT", name: "Sui", gecko: "sui", color: "#4DA2FF", basePrice: 1.3, sector: "Layer 1", aliases: ["sui"] },
  { symbol: "ARB", pair: "ARBUSDT", name: "Arbitrum", gecko: "arbitrum", color: "#28A0F0", basePrice: 0.8, sector: "Layer 2", aliases: ["arbitrum", "arb"] },
  { symbol: "OP", pair: "OPUSDT", name: "Optimism", gecko: "optimism", color: "#FF0420", basePrice: 1.9, sector: "Layer 2", aliases: ["optimism", "op mainnet"] },
  { symbol: "PEPE", pair: "PEPEUSDT", name: "Pepe", gecko: "pepe", color: "#4C9540", basePrice: 0.000011, sector: "Meme", aliases: ["pepe"] },
  { symbol: "ATOM", pair: "ATOMUSDT", name: "Cosmos", gecko: "cosmos", color: "#6F7390", basePrice: 7.5, sector: "Layer 1", aliases: ["cosmos", "atom"] },
  { symbol: "INJ", pair: "INJUSDT", name: "Injective", gecko: "injective-protocol", color: "#00F2FE", basePrice: 24, sector: "DeFi", aliases: ["injective", "inj"] },
  { symbol: "FIL", pair: "FILUSDT", name: "Filecoin", gecko: "filecoin", color: "#0090FF", basePrice: 4.8, sector: "Infrastructure", aliases: ["filecoin", "fil"] },
  { symbol: "ETC", pair: "ETCUSDT", name: "Ethereum Classic", gecko: "ethereum-classic", color: "#3AB83A", basePrice: 24, sector: "Layer 1", aliases: ["ethereum classic", "etc"] },
  { symbol: "XLM", pair: "XLMUSDT", name: "Stellar", gecko: "stellar", color: "#7D8CA3", basePrice: 0.1, sector: "Payments", aliases: ["stellar", "xlm"] },
  { symbol: "HBAR", pair: "HBARUSDT", name: "Hedera", gecko: "hedera-hashgraph", color: "#8A8A8A", basePrice: 0.08, sector: "Infrastructure", aliases: ["hedera", "hbar"] },
  { symbol: "AAVE", pair: "AAVEUSDT", name: "Aave", gecko: "aave", color: "#B6509E", basePrice: 110, sector: "DeFi", aliases: ["aave"] },
  { symbol: "RENDER", pair: "RENDERUSDT", name: "Render", gecko: "render-token", color: "#EE3A2B", basePrice: 7, sector: "AI", aliases: ["render", "rndr"] },
  { symbol: "FET", pair: "FETUSDT", name: "Artificial Superintelligence", gecko: "fetch-ai", color: "#1D2A4A", basePrice: 1.4, sector: "AI", aliases: ["fetch.ai", "fet", "asi alliance"] },
  { symbol: "PAXG", pair: "PAXGUSDT", name: "Gold (PAX Gold)", gecko: "pax-gold", color: "#E4C35A", basePrice: 3700, sector: "Payments", aliases: ["gold", "paxg", "pax gold", "xau", "sona", "सोना", "गोल्ड"] },
  { symbol: "WLD", pair: "WLDUSDT", name: "Worldcoin", gecko: "worldcoin-wld", color: "#9CA3AF", basePrice: 2.3, sector: "AI", aliases: ["worldcoin", "wld"] },
];

export const COIN_MAP: Record<string, Coin> = Object.fromEntries(COINS.map((c) => [c.symbol, c]));
const PALETTE = ["#2EF2C8", "#7C6CFF", "#F5B84A", "#FF6B9A", "#4CC9F0", "#A3E635", "#F97316", "#C084FC"];
const dynamic: Record<string, Coin> = {};
/** Registers any Binance USDT pair so every listed coin can be charted and analysed */
export function registerCoin(symbol: string, price?: number) {
  const s = symbol.toUpperCase();
  if (COIN_MAP[s]) return COIN_MAP[s];
  if (!dynamic[s]) {
    const h = [...s].reduce((a, c) => a + c.charCodeAt(0), 0);
    dynamic[s] = { symbol: s, pair: `${s}USDT`, name: s, gecko: "", color: PALETTE[h % PALETTE.length], basePrice: price || 1, sector: "Other", aliases: [s.toLowerCase()] };
  } else if (price) dynamic[s].basePrice = price;
  return dynamic[s];
}
export const getCoin = (s: string): Coin | undefined => COIN_MAP[s.toUpperCase()] || dynamic[s.toUpperCase()];
/** Known coin, or any valid-looking ticker (A–Z/0–9, 2–12 chars) as a Binance USDT pair */
export const resolveCoin = (s: string): Coin | undefined => getCoin(s) || (/^[A-Z0-9]{2,12}$/i.test(s) ? registerCoin(s) : undefined);

export const TIMEFRAMES = [
  { id: "5m", label: "5m", ms: 5 * 60e3, style: "Scalp" },
  { id: "15m", label: "15m", ms: 15 * 60e3, style: "Scalp" },
  { id: "30m", label: "30m", ms: 30 * 60e3, style: "Intraday" },
  { id: "1h", label: "1H", ms: 60 * 60e3, style: "Intraday" },
  { id: "2h", label: "2H", ms: 2 * 60 * 60e3, style: "Intraday" },
  { id: "4h", label: "4H", ms: 4 * 60 * 60e3, style: "Swing" },
  { id: "6h", label: "6H", ms: 6 * 60 * 60e3, style: "Swing" },
  { id: "12h", label: "12H", ms: 12 * 60 * 60e3, style: "Swing" },
  { id: "1d", label: "1D", ms: 24 * 60 * 60e3, style: "Position" },
] as const;
export type Timeframe = (typeof TIMEFRAMES)[number]["id"];
