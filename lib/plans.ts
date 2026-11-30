import type { Plan } from "./store";

export const PLANS: { id: Plan; price: number; tagline: string; features: string[]; highlight?: boolean; cta: string }[] = [
  {
    id: "Free",
    price: 0,
    tagline: "Everything you need to start reading the market.",
    cta: "Start free",
    features: ["40 AI analysis credits / day", "Charts for 400+ coins, 4 timeframes", "News radar globe + sentiment", "Paper trading · 10,000 USDT", "3 saved strategies", "40 copilot messages / day"],
  },
  {
    id: "Pro",
    price: 499,
    highlight: true,
    tagline: "For active traders who want every edge.",
    cta: "Go Pro",
    features: ["Unlimited AI analysis credits", "Full-market signal scanner", "Unlimited backtests · 50 strategies", "Funding & open-interest lane", "300 copilot messages / day", "50 open paper trades", "Priority engine refresh"],
  },
  {
    id: "Elite",
    price: 1499,
    tagline: "No limits. Built for power users and desks.",
    cta: "Go Elite",
    features: ["Everything in Pro", "Unlimited copilot & strategies", "Unlimited paper trades", "Multi-timeframe scanner presets", "Setup journal analytics", "Early access to new strategies"],
  },
];
