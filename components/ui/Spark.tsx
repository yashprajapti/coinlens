export function Spark({ data, up, w = 96, h = 30, className }: { data: number[]; up?: boolean; w?: number; h?: number; className?: string }) {
  const d = data.filter(Number.isFinite);
  if (d.length < 2) return <svg width={w} height={h} className={className} />;
  const min = Math.min(...d), max = Math.max(...d), r = max - min || 1;
  const pts = d.map((v, i) => [(i / (d.length - 1)) * w, h - 2 - ((v - min) / r) * (h - 4)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const isUp = up ?? d[d.length - 1] >= d[0];
  const c = isUp ? "#2FE39A" : "#FF4D6D";
  const id = `sp${Math.round(d[0] * 1e6) % 99999}${d.length}${isUp ? 1 : 0}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={c} stopOpacity=".28" />
          <stop offset="1" stopColor={c} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
