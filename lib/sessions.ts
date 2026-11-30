/** Trading sessions (weekday cash-market hours in local exchange time) and the macro calendar. */

export interface Session { id: string; name: string; city: string; tz: string; open: [number, number]; close: [number, number] }
export const SESSIONS: Session[] = [
  { id: "asia", name: "Asia", city: "Tokyo", tz: "Asia/Tokyo", open: [9, 0], close: [15, 0] },
  { id: "europe", name: "Europe", city: "London", tz: "Europe/London", open: [8, 0], close: [16, 30] },
  { id: "us", name: "US", city: "New York", tz: "America/New_York", open: [9, 30], close: [16, 0] },
];

/** wall-clock parts of `d` in time zone `tz` */
function parts(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: p.weekday as string };
}
/** UTC ms of a wall-clock time in tz (iterative offset fix, DST-safe enough for sessions) */
function zoned(y: number, mo: number, d: number, h: number, mi: number, tz: string) {
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let k = 0; k < 2; k++) {
    const p = parts(new Date(t), tz);
    const shown = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    t += Date.UTC(y, mo - 1, d, h, mi) - shown;
  }
  return t;
}

export interface SessionState { now: { s: Session; closesAt: number }[]; next: { s: Session; opensAt: number } }
export function sessionState(at = Date.now()): SessionState {
  const now: SessionState["now"] = [];
  let next: SessionState["next"] | null = null;
  for (const s of SESSIONS) {
    for (let dayOff = -1; dayOff <= 7; dayOff++) {
      const p = parts(new Date(at + dayOff * 86400e3), s.tz);
      if (p.wd === "Sat" || p.wd === "Sun") continue;
      const o = zoned(p.y, p.mo, p.d, s.open[0], s.open[1], s.tz);
      const c = zoned(p.y, p.mo, p.d, s.close[0], s.close[1], s.tz);
      if (at >= o && at < c) now.push({ s, closesAt: c });
      if (o > at && (!next || o < next.opensAt)) next = { s, opensAt: o };
    }
  }
  return { now, next: next! };
}

export const hms = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/* ------------------------------ macro calendar ------------------------------ */
export interface MacroEvent { date: Date; name: string; kind: "FOMC" | "NFP" | "CPI" | "PCE"; est: boolean }
// 2026 FOMC decision days (second day of each meeting, per the Fed's published schedule)
const FOMC_2026 = ["2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09"];
const firstFriday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m, 1)); while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1); return d; };
const nthWeekday = (y: number, m: number, wd: number, n: number) => { const d = new Date(Date.UTC(y, m, 1)); let c = 0; while (true) { if (d.getUTCDay() === wd && ++c === n) return new Date(d); d.setUTCDate(d.getUTCDate() + 1); } };
const lastWeekday = (y: number, m: number, wd: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return d; };
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Upcoming US macro events. FOMC dates are the published schedule; NFP/CPI/PCE use their usual timing and are marked "est." */
export function upcomingEvents(from = new Date(), count = 6): MacroEvent[] {
  const ev: MacroEvent[] = [];
  FOMC_2026.forEach((d) => ev.push({ date: new Date(d + "T18:00:00Z"), name: "FOMC rate decision", kind: "FOMC", est: false }));
  for (let k = 0; k < 4; k++) {
    const base = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + k, 1));
    const y = base.getUTCFullYear(), m = base.getUTCMonth();
    ev.push({ date: firstFriday(y, m), name: `US NFP · ${MON[m]} ${y}`, kind: "NFP", est: true });
    ev.push({ date: nthWeekday(y, m, 3, 2), name: `US CPI · ${MON[m]} ${y}`, kind: "CPI", est: true });
    ev.push({ date: lastWeekday(y, m, 5), name: `US PCE · ${MON[m]} ${y}`, kind: "PCE", est: true });
  }
  const start = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  return ev.filter((e) => e.date >= start).sort((a, b) => +a.date - +b.date).slice(0, count);
}
export const relDays = (d: Date) => { const n = Math.round((+d - Date.now()) / 86400e3); return n <= 0 ? "today" : n < 7 ? `${n}d` : n < 28 ? `${Math.round(n / 7)}w` : `${Math.round(n / 30)}mo`; };
