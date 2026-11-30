"use client";
import { useEffect, useRef, useState } from "react";
import { cn, fmtPrice } from "@/lib/utils";

/** Price that flashes green / red when it ticks */
export function Price({ value, className, prefix = "$" }: { value: number | undefined; className?: string; prefix?: string }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState<"" | "flash-up" | "flash-dn">("");
  const [k, setK] = useState(0);
  useEffect(() => {
    if (value !== undefined && prev.current !== undefined && value !== prev.current) {
      setFlash(value > prev.current ? "flash-up" : "flash-dn");
      setK((x) => x + 1);
    }
    prev.current = value;
  }, [value]);
  return (
    <span key={k} className={cn("num rounded px-0.5", flash, className)}>
      {value === undefined ? "—" : `${prefix}${fmtPrice(value)}`}
    </span>
  );
}
