/** Shown instantly while a terminal page loads — so every click gives feedback right away. */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-8 w-56 rounded-lg bg-white/[0.05]" />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="h-[420px] rounded-2xl bg-white/[0.035]" />
        <div className="space-y-3"><div className="h-48 rounded-2xl bg-white/[0.035]" /><div className="h-56 rounded-2xl bg-white/[0.035]" /></div>
      </div>
    </div>
  );
}
