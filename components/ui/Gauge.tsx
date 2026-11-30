/** Semicircle gauge 0..100 */
export function Gauge({ value, label, size = 170, colors = ["#FF4D6D", "#F5B84A", "#2FE39A"] }: { value: number; label?: string; size?: number; colors?: string[] }) {
  const v = Math.max(0, Math.min(100, value));
  const r = size / 2 - 12, cx = size / 2, cy = size / 2;
  const a = Math.PI * (1 - v / 100);
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  const id = `g${size}${colors.join("").replace(/#/g, "")}`;
  return (
    <svg width={size} height={size / 2 + 14} viewBox={`0 0 ${size} ${size / 2 + 14}`}>
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          {colors.map((c, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={c} />)}
        </linearGradient>
      </defs>
      <path d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`} stroke="rgba(255,255,255,.07)" strokeWidth="10" fill="none" strokeLinecap="round" />
      <path d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`} stroke={`url(#${id})`} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={`${Math.PI * r}`} strokeDashoffset={`${Math.PI * r * (1 - v / 100)}`} style={{ transition: "stroke-dashoffset 1s ease" }} />
      <circle cx={x} cy={y} r="7" fill="#02040A" stroke="#fff" strokeWidth="2.5" />
      <text x={cx} y={cy - 6} textAnchor="middle" className="fill-white font-semibold" style={{ fontSize: size * 0.2 }}>{Math.round(v)}</text>
      {label && <text x={cx} y={cy + 12} textAnchor="middle" className="fill-[#8391A7]" style={{ fontSize: 11 }}>{label}</text>}
    </svg>
  );
}
