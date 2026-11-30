"use client";

import { useEffect, useRef, useState } from "react";
import type { NewsItem } from "@/lib/news";
import { countryShort } from "@/lib/news";

export const countryOf = (n: NewsItem) => n.geo.country;

export interface CountryHeat { name: string; score: number; n: number; bull: number; bear: number }
export function countryHeat(items: NewsItem[]): Record<string, CountryHeat> {
  const m: Record<string, CountryHeat> = {};
  items.forEach((i) => {
    const c = i.geo.country;
    if (!c) return;
    m[c] = m[c] || { name: c, score: 0, n: 0, bull: 0, bear: 0 };
    m[c].score += i.sentiment * i.impact;
    m[c].n++;
    if (i.sentiment > 0.12) m[c].bull++;
    if (i.sentiment < -0.12) m[c].bear++;
  });
  Object.values(m).forEach((h) => (h.score = h.score / h.n));
  return m;
}

export const sentColor = (s: number, a = 1) => (s > 0.12 ? `rgba(34,230,140,${a})` : s < -0.12 ? `rgba(255,64,96,${a})` : `rgba(250,196,60,${a})`);

/** one fixed dot per location — coloured by the net sentiment of every story there */
interface Dot { key: string; lat: number; lng: number; label: string; country: string | null; score: number; n: number; top: NewsItem; items: NewsItem[] }
function dotsOf(items: NewsItem[]): Dot[] {
  const m = new Map<string, Dot>();
  items.filter((i) => i.geo.exact).forEach((i) => {
    const key = i.geo.label;
    const d = m.get(key);
    if (!d) m.set(key, { key, lat: i.geo.lat, lng: i.geo.lng, label: i.geo.label, country: i.geo.country, score: i.sentiment, n: 1, top: i, items: [i] });
    else { d.score += i.sentiment; d.n++; d.items.push(i); if (i.impact > d.top.impact) d.top = i; }
  });
  return [...m.values()].map((d) => ({ ...d, score: d.score / d.n }));
}

/** Realistic satellite earth with clouds. Each news location is one fixed dot; click a dot or a country to filter the feed. */
export function NewsGlobe({ items, onCountry, country, focus, height, onStory, selected }: {
  items: NewsItem[]; onCountry: (c: string | null) => void; country: string | null; focus?: { lat: number; lng: number } | null; height?: number;
  /** click a dot → open its top story */ onStory?: (id: string) => void; selected?: NewsItem | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const globe = useRef<any>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const cb = useRef({ onCountry, onStory });
  cb.current = { onCountry, onStory };
  const hover = useRef<any>(null);
  const countryRef = useRef<string | null>(country);
  countryRef.current = country;

  useEffect(() => {
    let dead = false, raf = 0, cleanupVis: (() => void) | null = null;
    let ro: ResizeObserver | null = null;
    (async () => {
      try {
        const [{ default: Globe }, THREE, countries] = await Promise.all([import("globe.gl"), import("three"), fetch("/countries.json").then((r) => r.json())]);
        if (dead || !el.current) return;
        const h = height ?? el.current.clientHeight;
        const g = new Globe(el.current, { animateIn: true })
          .backgroundColor("rgba(0,0,0,0)")
          .width(el.current.clientWidth)
          .height(h)
          .globeImageUrl("/globe/earth-day.jpg")
          .bumpImageUrl("/globe/earth-topology.jpg")
          .showAtmosphere(true)
          .atmosphereColor("#7cc4ff")
          .atmosphereAltitude(0.16)
          // countries are invisible until hovered — the earth stays photographic
          .polygonsData([])
          .polygonAltitude(0.004)
          .polygonCapCurvatureResolution(8)
          .polygonCapColor((d: any) => (d === hover.current || d.properties.n === countryRef.current ? "rgba(120,200,255,0.16)" : "rgba(0,0,0,0)"))
          .polygonSideColor(() => "rgba(0,0,0,0)")
          .polygonStrokeColor((d: any) => (d === hover.current || d.properties.n === countryRef.current ? "rgba(220,240,255,0.9)" : "rgba(0,0,0,0)"))
          .polygonsTransitionDuration(150)
          .polygonLabel((d: any) => `<div style="font:600 12px system-ui;color:#fff;background:#0b1220e6;padding:6px 10px;border-radius:8px;border:1px solid #ffffff22">${countryShort(d.properties.n)}</div>`)
          .onPolygonHover((d: any) => {
            hover.current = d;
            g.polygonCapColor(g.polygonCapColor()).polygonStrokeColor(g.polygonStrokeColor());
            if (el.current) el.current.style.cursor = d ? "pointer" : "grab";
          })
          .onPolygonClick((d: any) => cb.current.onCountry(d.properties.n))
          .onGlobeClick(() => cb.current.onCountry(null));

        // photographic material + slowly drifting cloud layer
        const mat = g.globeMaterial() as any;
        mat.bumpScale = 6;
        mat.shininess = 12;
        mat.specular = new THREE.Color("#1a2a44");
        const loader = new THREE.TextureLoader();
        loader.load("/globe/clouds.jpg", (tex: any) => {
          if (dead) return;
          const clouds = new THREE.Mesh(
            new THREE.SphereGeometry(g.getGlobeRadius() * 1.006, 75, 75),
            new THREE.MeshPhongMaterial({ color: 0xffffff, alphaMap: tex, transparent: true, opacity: 0.85, depthWrite: false })
          );
          g.scene().add(clouds);
          const spin = () => { clouds.rotation.y += 0.00012; raf = requestAnimationFrame(spin); };
          spin();
        });
        const ctl = g.controls() as any;
        ctl.autoRotate = true;
        ctl.autoRotateSpeed = 0.3;
        ctl.minDistance = 150;
        ctl.maxDistance = 520;
        g.pointOfView({ lat: 38, lng: 5, altitude: 2.3 });
        el.current.addEventListener("pointerdown", () => { ctl.autoRotate = false; });
        globe.current = g;
        // country outlines are the heaviest geometry — add them once the page is idle so the first paint stays fast
        const addPolys = () => { if (!dead) g.polygonsData(countries.features); };
        (window as any).requestIdleCallback ? (window as any).requestIdleCallback(addPolys, { timeout: 2500 }) : setTimeout(addPolys, 1200);
        // stop rendering while the tab is hidden
        const vis = () => { if (document.hidden) g.pauseAnimation?.(); else g.resumeAnimation?.(); };
        document.addEventListener("visibilitychange", vis);
        cleanupVis = () => document.removeEventListener("visibilitychange", vis);
        ro = new ResizeObserver(() => { if (el.current) g.width(el.current.clientWidth).height(height ?? el.current.clientHeight); });
        ro.observe(el.current);
        setReady(true);
      } catch (e) {
        console.warn("[NewsGlobe] WebGL unavailable", e);
        setFailed(true);
      }
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      cleanupVis?.();
      const g = globe.current, host = el.current;
      globe.current = null;
      try { g?.pauseAnimation?.(); } catch {}
      // tear down after the next page has painted, so leaving Earth Radar feels instant
      setTimeout(() => {
        try { g?.polygonsData?.([]); g?.pointsData?.([]); g?.ringsData?.([]); g?.renderer?.()?.dispose?.(); g?._destructor?.(); } catch {}
        if (host) host.innerHTML = "";
      }, 400);
    };
  }, [height]);

  useEffect(() => {
    const g = globe.current;
    if (!g || !ready) return;
    const dots = dotsOf(items);
    g.pointsData(dots)
      .pointLat((d: Dot) => d.lat)
      .pointLng((d: Dot) => d.lng)
      .pointColor((d: Dot) => sentColor(d.score, 1))
      .pointAltitude(0.006)
      .pointRadius((d: Dot) => 0.42 + Math.min(0.35, d.n * 0.05))
      .pointResolution(18)
      .pointsMerge(false)
      .pointLabel((d: Dot) => `<div style="max-width:280px;font:12px system-ui;color:#fff;background:#0b1220ee;padding:8px 10px;border-radius:10px;border:1px solid #ffffff22"><div style="font:600 10.5px ui-monospace;letter-spacing:.08em;color:${sentColor(d.score)}">${d.label.toUpperCase()} · ${d.n} ${d.n > 1 ? "STORIES" : "STORY"}</div><div style="margin-top:4px;line-height:1.35">${d.top.title.replace(/</g, "&lt;")}</div></div>`)
      .onPointClick((d: Dot) => (cb.current.onStory ? cb.current.onStory(d.top.id) : cb.current.onCountry(d.country)));
    // soft glow ring behind each dot (fixed, no flashing bars) + a big pulse on the selected story
    const sel = selected && selected.geo.exact ? [{ lat: selected.geo.lat, lng: selected.geo.lng, score: selected.sentiment, sel: true }] : [];
    g.ringsData([...dots, ...sel])
      .ringLat((d: any) => d.lat)
      .ringLng((d: any) => d.lng)
      .ringColor((d: any) => (t: number) => (d.sel ? `rgba(255,255,255,${Math.max(0, 0.9 - t)})` : sentColor(d.score, Math.max(0, 0.55 - t * 0.55))))
      .ringMaxRadius((d: any) => (d.sel ? 5.5 : 2.2))
      .ringPropagationSpeed((d: any) => (d.sel ? 2.4 : 0.9))
      .ringRepeatPeriod((d: any) => (d.sel ? 900 : 2600))
      .ringAltitude(0.005);
  }, [items, ready, selected]);

  useEffect(() => {
    const g = globe.current;
    if (!g || !ready) return;
    g.polygonCapColor(g.polygonCapColor()).polygonStrokeColor(g.polygonStrokeColor());
  }, [country, ready]);

  useEffect(() => {
    const g = globe.current;
    if (!g || !ready || !focus) return;
    (g.controls() as any).autoRotate = false;
    g.pointOfView({ lat: focus.lat, lng: focus.lng, altitude: 1.15 }, 1300);
  }, [focus, ready]);

  if (failed) return <div className="grid h-full place-items-center text-sm text-mute">The 3D globe needs WebGL — turn on hardware acceleration in your browser settings.</div>;
  return (
    <div className="globe-wrap relative h-full w-full" style={height ? { height } : undefined}>
      {!ready && <div className="absolute inset-0 grid place-items-center"><div className="h-64 w-64 animate-pulse rounded-full bg-gradient-to-br from-[#1d4ed8]/30 to-[#34F5C5]/10 blur-2xl" /></div>}
      <div ref={el} className="absolute inset-0" />
    </div>
  );
}
