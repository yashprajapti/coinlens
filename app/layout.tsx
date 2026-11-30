import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Suspense } from "react";
import { AppProvider } from "@/lib/store";
import { RouteProgress } from "@/components/RouteProgress";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://coinlens.ai";
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "CoinLens — AI crypto trading setups, news radar & live proof", template: "%s · CoinLens" },
  description:
    "CoinLens is an AI crypto trading terminal: tested trade setups (entry, stop-loss, targets) for 400+ coins on every timeframe, an AI copilot and voice agent, a global news radar, paper trading and a public live track record of every signal.",
  applicationName: "CoinLens",
  keywords: ["CoinLens", "coinlens ai", "crypto trading AI", "crypto signals", "bitcoin setup", "trade setups", "crypto news radar", "AI copilot trading", "paper trading crypto", "live track record", "technical analysis"],
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CoinLens", statusBarStyle: "black-translucent" },
  authors: [{ name: "Yash Prajapati" }],
  creator: "Yash Prajapati",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: { title: "CoinLens — AI crypto trading intelligence", description: "Tested setups, AI copilot, global news radar and a public live track record.", url: SITE, siteName: "CoinLens", type: "website", images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "CoinLens" }] },
  twitter: { card: "summary", title: "CoinLens — AI crypto trading intelligence", description: "Tested setups, AI copilot, global news radar and a public live track record.", images: ["/icon-512.png"] },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : undefined,
};
const JSONLD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "CoinLens",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  url: SITE,
  description: "AI crypto trading terminal with tested trade setups, AI copilot, global news radar, paper trading and a public live track record.",
  creator: { "@type": "Person", name: "Yash Prajapati" },
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
};

export const viewport: Viewport = { themeColor: "#02040A" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen font-sans" suppressHydrationWarning>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSONLD) }} />
        <Suspense fallback={null}><RouteProgress /></Suspense>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
