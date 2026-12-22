export default function RadialGauge({ value, max = 100, label, unit, badgeText, badgeTone = 'green', subtitle, strokeColor = '#22c55e' }) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const offset = circumference * (1 - pct / 100);

  const toneClasses = {
    green: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    red: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    blue: 'bg-sky-500/15 text-sky-400 border-sky-500/30'
  };

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 backdrop-blur-xl shadow-lg hover:border-slate-700/80 transition">
      <div className="relative h-24 w-24 shrink-0">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 110 110">
          <circle cx="55" cy="55" r={radius} fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth="9" />
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.45s ease, stroke 0.3s ease', filter: `drop-shadow(0 0 6px ${strokeColor}66)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold text-white leading-none">{Math.round(value)}{unit === '%' ? '%' : ''}</span>
          <span className="mt-1 text-[10px] text-slate-400">{unit === '%' ? 'Doluluk' : unit}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 min-w-0">
        <span className="text-xs font-semibold text-slate-400">{label}</span>
        <span className={`w-fit rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${toneClasses[badgeTone] || toneClasses.green}`}>
          {badgeText}
        </span>
        <span className="text-xs text-slate-400 truncate">{subtitle}</span>
      </div>
    </div>
  );
}
