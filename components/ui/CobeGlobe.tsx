"use client";
import createGlobe from "cobe";
import { useEffect, useRef } from "react";

export interface GlobeMarker { location: [number, number]; size: number }

/** Dotted WebGL globe with pulsing "radiation" markers */
export function CobeGlobe({ markers, className, speed = 0.0032, glow = [0.18, 0.95, 0.78] as [number, number, number] }: { markers: GlobeMarker[]; className?: string; speed?: number; glow?: [number, number, number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number | null>(null);
  const offset = useRef(0);
  const mk = useRef(markers);
  mk.current = markers;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let phi = 0.6, width = canvas.offsetWidth, t = 0;
    const onResize = () => { width = canvas.offsetWidth; };
    window.addEventListener("resize", onResize);
    let globe: ReturnType<typeof createGlobe> | null = null;
    try {
      globe = createGlobe(canvas, {
        devicePixelRatio: 2,
        width: width * 2,
        height: width * 2,
        phi,
        theta: 0.28,
        dark: 1,
        diffuse: 1.25,
        mapSamples: 18000,
        mapBrightness: 5.5,
        baseColor: [0.07, 0.13, 0.22],
        markerColor: [0.18, 0.95, 0.78],
        glowColor: glow,
        opacity: 0.92,
        markers: mk.current,
        onRender: (state) => {
          t += 0.045;
          if (drag.current === null) phi += speed;
          state.phi = phi + offset.current;
          state.width = width * 2;
          state.height = width * 2;
          // radiation pulse: markers breathe at different phases
          state.markers = mk.current.map((m, i) => ({ location: m.location, size: m.size * (0.65 + 0.45 * Math.abs(Math.sin(t + i * 0.9))) }));
        },
      } as any);
    } catch {
      /* WebGL unavailable */
    }
    setTimeout(() => canvas && (canvas.style.opacity = "1"), 50);
    return () => { globe?.destroy(); window.removeEventListener("resize", onResize); };
  }, [speed, glow]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ width: "100%", height: "100%", aspectRatio: "1", opacity: 0, transition: "opacity 1.2s ease", contain: "layout paint size", cursor: "grab" }}
      onPointerDown={(e) => { drag.current = e.clientX - offset.current * 200; (e.target as HTMLElement).style.cursor = "grabbing"; }}
      onPointerUp={(e) => { drag.current = null; (e.target as HTMLElement).style.cursor = "grab"; }}
      onPointerOut={() => { drag.current = null; }}
      onPointerMove={(e) => { if (drag.current !== null) offset.current = (e.clientX - drag.current) / 200; }}
    />
  );
}
