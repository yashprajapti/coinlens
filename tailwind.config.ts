import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        void: { 950: "#02040A", 900: "#050912", 850: "#08101C", 800: "#0B1524", 700: "#122036", 600: "#1B2D4A" },
        mint: { DEFAULT: "#2EF2C8", soft: "#8DFBE3", deep: "#12B894" },
        iris: { DEFAULT: "#7C6CFF", soft: "#B1A8FF" },
        bull: "#2FE39A",
        bear: "#FF4D6D",
        hold: "#F5B84A",
        mute: "#8391A7",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      keyframes: {
        ticker: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } },
        float: { "0%,100%": { transform: "translate(0,0) scale(1)" }, "50%": { transform: "translate(30px,-24px) scale(1.08)" } },
        scan: { "0%": { transform: "translateY(-100%)" }, "100%": { transform: "translateY(100vh)" } },
        blink: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".25" } },
        shimmer: { from: { backgroundPosition: "200% 0" }, to: { backgroundPosition: "-200% 0" } },
        pulseRing: { "0%": { transform: "scale(.6)", opacity: ".8" }, "100%": { transform: "scale(2.4)", opacity: "0" } },
        spinSlow: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        ticker: "ticker 60s linear infinite",
        float: "float 16s ease-in-out infinite",
        scan: "scan 4s linear infinite",
        blink: "blink 1.4s ease-in-out infinite",
        shimmer: "shimmer 5s linear infinite",
        "pulse-ring": "pulseRing 2.2s cubic-bezier(.2,.6,.3,1) infinite",
        "spin-slow": "spinSlow 20s linear infinite",
      },
    },
  },
  plugins: [],
};
export default config;
