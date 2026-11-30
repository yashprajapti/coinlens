/** Offline fallback headlines (used only when live RSS feeds are unreachable — the UI shows DEMO). */
import type { RawNews } from "./news";

const H: [string, string, number][] = [
  ["Bitcoin ETF inflows extend multi-day streak as institutions add exposure", "Spot bitcoin funds in the U.S. recorded another day of net inflows, led by BlackRock and Fidelity products.", 0.4],
  ["Ethereum developers set date for next network upgrade on testnet", "Core developers agreed on a testnet schedule for the upgrade, which targets lower fees for rollups.", 1.2],
  ["Solana DEX volume climbs to record as memecoin activity returns", "Decentralized exchanges on Solana processed record weekly volume, according to on-chain data.", 2.1],
  ["Fed officials signal patience on rate cuts as inflation cools slowly", "Several Federal Reserve officials said they want more evidence before cutting interest rates.", 3.0],
  ["DeFi lending protocol exploited for $12M, team pauses contracts", "Attackers drained funds from a lending pool on Arbitrum; the team says user deposits elsewhere are safe.", 3.6],
  ["XRP rallies after court ruling brings regulatory clarity", "XRP jumped as traders reacted to a favourable ruling in a long-running U.S. case.", 4.4],
  ["Hong Kong regulator approves new licensed crypto exchanges", "The SFC granted licences to additional virtual-asset trading platforms, expanding the city's regulated market.", 5.0],
  ["Dogecoin slides as whale wallets move tokens to exchanges", "Large holders transferred DOGE to exchanges, a pattern that often precedes selling pressure.", 5.8],
  ["Chainlink $LINK partners with global bank consortium on tokenization pilot", "The pilot uses Chainlink's cross-chain protocol to settle tokenized fund units.", 6.5],
  ["South Korea tightens rules for crypto exchanges, Upbit and Bithumb respond", "New guidelines require stricter listing reviews and user-protection reserves.", 7.1],
  ["Bitcoin miners' revenue falls as hashprice drops after difficulty jump", "Mining difficulty rose to a new high, squeezing margins for smaller operators.", 8.0],
  ["BNB Chain launches upgrade that cuts block times in half", "The upgrade went live on mainnet, and validators reported a smooth transition.", 9.2],
  ["Crypto liquidations top $400M as Bitcoin briefly drops below key support", "Leveraged long positions were wiped out during a sharp intraday sell-off.", 10.0],
  ["Dubai's VARA grants full licence to major exchange", "The licence lets the exchange offer derivatives to qualified investors in the UAE.", 11.4],
  ["Avalanche subnet adoption grows as gaming studios launch chains", "Several studios announced dedicated Avalanche chains for in-game economies.", 12.3],
  ["EU's MiCA rules push stablecoin issuers to update reserves", "Issuers serving European users are adjusting reserve structures to comply with MiCA.", 13.5],
  ["Cardano ADA holders approve treasury proposal in on-chain vote", "The vote funds ecosystem development over the next year.", 14.8],
  ["Japan's FSA considers reclassifying crypto as financial products", "The change could open the door to crypto ETFs and lower taxes in Japan.", 16.0],
  ["Pepe and Shiba Inu tumble as memecoin rotation fades", "Memecoins underperformed the wider market after a strong run last week.", 17.2],
  ["India's crypto exchanges report surge in new users despite tax burden", "Platforms in Mumbai and Bengaluru said sign-ups rose sharply this quarter.", 18.4],
  ["SEC delays decision on new altcoin ETF applications", "The agency extended its review period for several spot altcoin ETF filings.", 19.6],
  ["Ethereum staking inflows rise as liquid staking yields improve", "Deposits into staking contracts climbed for the third straight week.", 21.0],
  ["Toncoin TON jumps as Telegram expands in-app wallet features", "New wallet features give Telegram users easier access to TON-based apps.", 22.5],
  ["Brazil's central bank advances digital real pilot with crypto firms", "Several crypto firms joined the next phase of the Drex pilot in São Paulo.", 24.0],
  ["Bitcoin holds steady as traders await U.S. CPI data", "Options markets priced in elevated volatility ahead of the inflation report.", 26.0],
  ["Near Protocol unveils AI agent framework, NEAR gains", "The framework lets developers deploy autonomous agents that transact on-chain.", 28.0],
  ["Major exchange suffers outage during volatile trading hours", "Users reported failed orders for about 40 minutes before service was restored.", 30.0],
  ["Nigeria's SEC issues new framework for digital-asset platforms", "The rules set capital requirements for exchanges operating in Lagos and beyond.", 33.0],
  ["Litecoin network activity hits yearly high on payments demand", "Merchant processors reported higher LTC payment volume.", 36.0],
  ["Aave governance approves expansion to a new layer-2 network", "The deployment is expected to go live within weeks.", 40.0],
  ["Singapore's MAS publishes stablecoin framework update", "The update clarifies reserve and redemption rules for single-currency stablecoins.", 44.0],
  ["Render and Fetch.ai lead AI tokens higher on sector optimism", "AI-linked tokens outperformed as investors rotated into the theme.", 48.0],
  ["Polkadot DOT slips after parachain auction demand weakens", "Fewer projects bid for slots, raising concerns about ecosystem growth.", 52.0],
  ["Crypto fund outflows hit $300M as risk appetite fades", "Weekly data showed investors pulling money from digital-asset funds.", 56.0],
  ["Stellar XLM integrates with remittance firm in the Philippines", "The partnership targets faster, cheaper cross-border payments to Manila.", 60.0],
  ["Arbitrum ARB treasury proposal sparks debate among token holders", "Some delegates warned the spending plan could dilute holders.", 64.0],
];
const SRC = ["CoinDesk", "Cointelegraph", "Decrypt", "The Block", "CryptoSlate", "Bitcoin Magazine"];
const WORLD: [string, string, number, "macro" | "geopolitical", string][] = [
  ["US jobs report beats expectations as hiring stays resilient", "Payrolls rose more than forecast while wage growth cooled slightly.", 1.5, "macro", "CNBC Economy"],
  ["ECB leaves rates unchanged, signals caution on inflation", "Policymakers in Frankfurt kept borrowing costs steady.", 6.2, "macro", "MarketWatch"],
  ["China factory activity contracts for a second month", "Official PMI data from Beijing pointed to weak demand.", 9.4, "macro", "Investing.com"],
  ["Japan's yen slides as BOJ holds policy steady", "Tokyo markets reacted to the central bank's decision.", 12.1, "macro", "CNBC Markets"],
  ["India's RBI keeps repo rate unchanged, cuts growth outlook", "The Mumbai-based central bank held rates for a third meeting.", 16.0, "macro", "Investing.com"],
  ["Oil jumps as tensions rise in the Middle East", "Brent crude gained after reports of attacks on shipping near Yemen.", 3.3, "geopolitical", "Al Jazeera"],
  ["Russia and Ukraine hold new round of ceasefire talks", "Negotiators met in Istanbul with no breakthrough announced.", 7.5, "geopolitical", "BBC World"],
  ["EU agrees new sanctions package targeting shadow fleet", "Brussels finalised measures after weeks of negotiation.", 11.0, "geopolitical", "The Guardian"],
  ["Tariff dispute escalates between Washington and Beijing", "New duties on chips and batteries were announced by the White House.", 14.5, "geopolitical", "NYT World"],
  ["UK inflation eases, boosting bets on Bank of England cut", "London markets priced in a rate cut before year-end.", 19.0, "macro", "MarketWatch"],
  ["Brazil's central bank raises rates to fight inflation", "The decision in São Paulo surprised some economists.", 23.0, "macro", "CNBC Economy"],
  ["Protests grow in Argentina over austerity measures", "Thousands marched in Buenos Aires against spending cuts.", 27.0, "geopolitical", "BBC World"],
];

export function SAMPLE_NEWS(): RawNews[] {
  const now = Date.now();
  return [
    ...H.map(([title, summary, h], i) => ({ title, summary, link: `#sample-${i}`, source: SRC[i % SRC.length], published: now - h * 3.6e6, kind: "crypto" as const })),
    ...WORLD.map(([title, summary, h, kind, source], i) => ({ title, summary, link: `#world-${i}`, source, published: now - h * 3.6e6, kind })),
  ];
}
