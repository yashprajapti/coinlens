import { useId } from "react";
import { cn } from "@/lib/utils";

/** Change this to "aperture" or "monogram" to switch the whole app to another logo option. */
export const LOGO_VARIANT: "eye" | "aperture" | "monogram" = "aperture";

export function LogoMark({ className, variant = LOGO_VARIANT }: { className?: string; variant?: "eye" | "aperture" | "monogram" }) {
  const id = useId().replace(/:/g, "");
  const grad = (
    <linearGradient id={`g${id}`} x1="4" y1="6" x2="44" y2="42" gradientUnits="userSpaceOnUse">
      <stop stopColor="#34F5C5" />
      <stop offset="0.5" stopColor="#3B9CFF" />
      <stop offset="1" stopColor="#8B5CFF" />
    </linearGradient>
  );
  if (variant === "monogram")
    return (
      <svg viewBox="0 0 48 48" className={cn("h-8 w-8", className)} fill="none" aria-hidden>
        <defs>{grad}</defs>
        <rect width="48" height="48" rx="14" fill={`url(#g${id})`} />
        <path d="M33.5 15.5A12 12 0 1 0 33.5 32.5" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" />
        <rect x="20.3" y="17" width="4.4" height="11" rx="1.4" fill="#fff" />
        <path d="M22.5 13.5v3.5M22.5 28v4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="33.8" cy="24" r="2.6" fill="#fff" />
      </svg>
    );
  if (variant === "aperture")
    return (
      <svg viewBox="0 0 48 48" className={cn("h-8 w-8", className)} fill="none" aria-hidden>
        <defs>{grad}</defs>
        <rect width="48" height="48" rx="14" fill="#060B16" />
        <rect x=".75" y=".75" width="46.5" height="46.5" rx="13.25" stroke={`url(#g${id})`} strokeOpacity=".55" strokeWidth="1.5" />
        <g transform="translate(24 24)">
          {[0, 60, 120, 180, 240, 300].map((r, i) => <path key={r} d="M0-15 L6.5-3.8 L0 0 Z" transform={`rotate(${r})`} fill={i % 2 ? "#3B9CFF" : "#34F5C5"} opacity={0.75 + (i % 3) * 0.1} />)}
          <circle r="4.2" fill="#060B16" />
          <circle r="1.9" fill="#fff" />
        </g>
      </svg>
    );
  return (
    <svg viewBox="0 0 48 48" className={cn("h-8 w-8", className)} fill="none" aria-hidden>
      <defs>
        {grad}
        <radialGradient id={`r${id}`} cx="24" cy="24" r="10" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B9CFF" stopOpacity=".5" />
          <stop offset="1" stopColor="#3B9CFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="#060B16" />
      <rect x=".75" y=".75" width="46.5" height="46.5" rx="13.25" stroke="#ffffff" strokeOpacity=".07" strokeWidth="1.5" />
      <path d="M5 24C10 14.5 16.5 10 24 10s14 4.5 19 14c-5 9.5-11.5 14-19 14S10 33.5 5 24Z" stroke={`url(#g${id})`} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="10" fill={`url(#r${id})`} />
      <path d="M19 27.5l3.2-3.4 2.6 2 4.4-5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29.4" cy="21" r="1.7" fill="#fff" />
    </svg>
  );
}

export function Logo({ className, small }: { className?: string; small?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={small ? "h-7 w-7" : "h-8 w-8"} />
      <span className={cn("font-semibold tracking-[-0.03em] text-white", small ? "text-[15.5px]" : "text-[17.5px]")}>
        Coin<span className="bg-gradient-to-r from-[#34F5C5] via-[#3B9CFF] to-[#8B5CFF] bg-clip-text text-transparent">Lens</span>
      </span>
    </span>
  );
}
