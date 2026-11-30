/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  poweredByHeader: false,
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined, // Docker / VPS build
  compress: true,
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
    ] }];
  },
  experimental: { optimizePackageImports: ["lucide-react", "framer-motion"] },
  images: { remotePatterns: [{ protocol: "https", hostname: "assets.coingecko.com" }, { protocol: "https", hostname: "coin-images.coingecko.com" }] },
};
export default nextConfig;
