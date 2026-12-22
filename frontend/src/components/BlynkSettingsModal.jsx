import { useState, useEffect } from 'react';
import { X } from 'lucide-react';

export default function BlynkSettingsModal({ open, config, onClose, onSave }) {
  const [form, setForm] = useState(config);

  useEffect(() => {
    setForm(config);
  }, [config, open]);

  if (!open) return null;

  const updatePin = (key, val) => {
    setForm((prev) => ({ ...prev, pins: { ...prev.pins, [key]: val } }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...form,
      backendUrl: (form.backendUrl || 'http://localhost:3000').trim().replace(/\/+$/, ''),
      token: form.token.trim(),
      server: form.server.trim() || 'https://blynk.cloud',
      threshold: Math.max(3, Math.min(100, Number(form.threshold) || 15))
    });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-sky-500/30 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Bağlantı Ayarları (Backend &amp; Blynk)</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-emerald-400">Backend API Sunucu Adresi (Express / PostgreSQL)</label>
            <input
              type="text"
              value={form.backendUrl || 'https://sheet-rocks-constraints-auction.trycloudflare.com'}
              onChange={(e) => setForm({ ...form, backendUrl: e.target.value })}
              placeholder="https://sheet-rocks-constraints-auction.trycloudflare.com"
              className="w-full rounded-xl border border-emerald-500/40 bg-[#050816] px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">Blynk Auth Token (İsteğe Bağlı)</label>
            <input
              type="text"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              placeholder="Örn: GvPQkNmV..."
              className="w-full rounded-xl border border-slate-700 bg-[#050816] px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Blynk Sunucu Adresi</label>
              <input
                type="text"
                value={form.server}
                onChange={(e) => setForm({ ...form, server: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#050816] px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">LED / Dolu Eşiği (cm)</label>
              <input
                type="number"
                min="3"
                max="100"
                value={form.threshold}
                onChange={(e) => setForm({ ...form, threshold: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#050816] px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-bold text-sky-400">Sanal Pin Eşleştirmeleri (Virtual Pins)</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['slot1', 'Park Yeri 1'],
                ['slot2', 'Park Yeri 2'],
                ['sensor1', 'Sensör 1 (cm)'],
                ['sensor2', 'Sensör 2 (cm)'],
                ['occupancy', 'Doluluk (%)'],
                ['barrier', 'Bariyer']
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="mb-1 block text-[11px] text-slate-400">{label}</label>
                  <input
                    type="text"
                    value={form.pins[key]}
                    onChange={(e) => updatePin(key, e.target.value)}
                    className="w-full min-w-0 rounded-lg border border-slate-700 bg-[#050816] px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              İptal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-sky-500/20 hover:opacity-95"
            >
              Kaydet ve Uygula
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
