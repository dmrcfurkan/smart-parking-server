export default function ParkingBay({ id, occupied, distance, threshold, timerText, accent = 'sky' }) {
  const gradId = `carGrad-${id}`;
  const isSky = accent === 'sky';

  return (
    <div
      className={`rounded-2xl border-2 p-4 transition-all duration-300 ${
        occupied
          ? 'border-rose-500/75 bg-rose-950/15 shadow-[inset_0_0_28px_rgba(239,68,68,0.12)]'
          : 'border-emerald-500/35 bg-slate-900/75'
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-xs font-bold tracking-wider text-slate-200">PARK YERİ 0{id}</span>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              occupied
                ? 'bg-rose-500 shadow-[0_0_12px_#ef4444,0_0_20px_#ef4444]'
                : 'bg-emerald-500 shadow-[0_0_8px_#22c55e]'
            }`}
          />
          <span>{occupied ? 'LED Yanıyor' : 'LED Sönük'}</span>
        </div>
      </div>

      <div className="relative mb-3 flex h-48 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-700/80 bg-[#070b16]">
        {/* HC-SR04 Sensör + Radar Dalgaları */}
        <div className="absolute top-2 flex flex-col items-center">
          <span className="rounded-md border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
            HC-SR04 #{id}
          </span>
          <div className="mt-1 flex flex-col items-center">
            <span className={`radar-arc h-1.5 w-6 rounded-full border-b-2 ${occupied ? 'border-rose-500/80' : 'border-sky-400/60'}`} />
            <span className={`radar-arc h-1.5 w-9 rounded-full border-b-2 ${occupied ? 'border-rose-500/80' : 'border-sky-400/60'}`} style={{ animationDelay: '0.25s' }} />
            <span className={`radar-arc h-1.5 w-12 rounded-full border-b-2 ${occupied ? 'border-rose-500/80' : 'border-sky-400/60'}`} style={{ animationDelay: '0.5s' }} />
          </div>
        </div>

        {/* SVG Üstten Görünüm Araç */}
        <svg
          viewBox="0 0 120 200"
          className={`mt-5 h-32 w-20 drop-shadow-[0_12px_16px_rgba(0,0,0,0.75)] transition-all duration-500 ${
            occupied ? 'translate-y-1 scale-100 opacity-100' : 'translate-y-28 scale-75 opacity-0'
          }`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isSky ? '#38bdf8' : '#a855f7'} />
              <stop offset="100%" stopColor={isSky ? '#1d4ed8' : '#6d28d9'} />
            </linearGradient>
          </defs>
          <rect x="20" y="16" width="80" height="168" rx="24" fill={`url(#${gradId})`} stroke={isSky ? '#93c5fd' : '#d8b4fe'} strokeWidth="2" />
          <rect x="30" y="48" width="60" height="36" rx="10" fill="#0f172a" opacity="0.88" />
          <rect x="32" y="128" width="56" height="28" rx="8" fill="#0f172a" opacity="0.78" />
          <rect x="34" y="88" width="52" height="36" rx="6" fill={isSky ? '#60a5fa' : '#c084fc'} opacity="0.45" />
          <rect x="26" y="16" width="16" height="6" rx="3" fill="#fef08a" />
          <rect x="78" y="16" width="16" height="6" rx="3" fill="#fef08a" />
          <rect x="26" y="178" width="18" height="5" rx="2" fill="#ef4444" />
          <rect x="76" y="178" width="18" height="5" rx="2" fill="#ef4444" />
        </svg>

        <span
          className={`absolute bottom-2.5 rounded-full border px-3 py-0.5 text-[11px] font-extrabold tracking-widest ${
            occupied
              ? 'border-rose-500/50 bg-rose-500/20 text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
          }`}
        >
          {occupied ? 'DOLU' : 'BOŞ'}
        </span>
      </div>

      {/* Mesafe Barı ve Süre */}
      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <span className="text-slate-400">Ölçülen Mesafe</span>
          <strong className="font-mono text-slate-100">{distance.toFixed(2)} cm</strong>
        </div>
        <div className="relative h-2 overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full transition-all duration-300 ${occupied ? 'bg-gradient-to-r from-rose-500 to-orange-500' : 'bg-gradient-to-r from-sky-400 to-blue-600'}`}
            style={{ width: `${Math.min(100, Math.max(0, distance))}%` }}
          />
          <div
            className="absolute inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_6px_#f59e0b]"
            style={{ left: `${Math.min(95, threshold)}%` }}
            title={`LED Eşiği: ${threshold} cm`}
          />
        </div>
        <div className="flex justify-between border-t border-slate-800 pt-2 text-[11px] text-slate-400">
          <span>Park Süresi</span>
          <strong className={`font-mono ${occupied ? 'text-rose-300' : 'text-slate-300'}`}>{timerText}</strong>
        </div>
      </div>
    </div>
  );
}
