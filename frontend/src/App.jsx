import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Activity, Bot, Car, Cpu, Download, LayoutDashboard, Play, Radio,
  Send, Settings, ShieldAlert, ShieldCheck, Square, Trash2, Wifi, WifiOff
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import { analyzeParking, DEFAULT_HOURLY_PROFILE, trainModelFromDataset } from './utils/aiEngine';
import RadialGauge from './components/RadialGauge';
import ParkingBay from './components/ParkingBay';
import BlynkSettingsModal from './components/BlynkSettingsModal';

const STORAGE_KEY = 'parkai_react_blynk_config_v1';

const DEFAULT_CONFIG = {
  backendUrl: 'https://sheet-rocks-constraints-auction.trycloudflare.com',
  token: '',
  server: 'https://blynk.cloud',
  threshold: 15,
  pins: {
    slot1: 'v0',
    slot2: 'v1',
    sensor1: 'v2',
    sensor2: 'v3',
    occupancy: 'v4',
    barrier: 'v5'
  }
};

const SIM_SCENARIOS = [
  { s1: 38, s2: 42, barrier: false },
  { s1: 21, s2: 41, barrier: true },
  { s1: 8, s2: 40, barrier: false },
  { s1: 8, s2: 19, barrier: true },
  { s1: 7, s2: 9, barrier: false },
  { s1: 35, s2: 9, barrier: true },
  { s1: 37, s2: 40, barrier: false }
];

function formatTime(d = new Date()) {
  return d.toLocaleTimeString('tr-TR', { hour12: false });
}

function formatDuration(ms) {
  if (!ms || ms < 0) return '00:00:00';
  const total = Math.floor(ms / 1000);
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function parseOccupied(val, distance, threshold) {
  if (typeof val === 'string') {
    const l = val.trim().toLowerCase();
    if (l.includes('dolu') || l === '1' || l === 'true') return true;
    if (l.includes('bos') || l.includes('boş') || l === '0' || l === 'false') return false;
  }
  return distance < threshold;
}

function parseBarrier(val) {
  if (typeof val === 'string') {
    const l = val.trim().toLowerCase();
    return l.includes('acik') || l.includes('açık') || l === '1' || l === 'true';
  }
  return Boolean(val);
}

export default function App() {
  const [config, setConfig] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_CONFIG;
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_CONFIG, ...parsed, pins: { ...DEFAULT_CONFIG.pins, ...(parsed.pins || {}) } };
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  const [mode, setMode] = useState('sim');
  const [connStatus, setConnStatus] = useState({ kind: 'sim', text: 'Simülasyon Aktif' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoSim, setAutoSim] = useState(false);
  const [clock, setClock] = useState(formatTime());
  const [nowTs, setNowTs] = useState(Date.now());

  const [sensor1, setSensor1] = useState(36.98);
  const [sensor2, setSensor2] = useState(40.16);
  const [slot1Occupied, setSlot1Occupied] = useState(false);
  const [slot2Occupied, setSlot2Occupied] = useState(false);
  const [slot1Since, setSlot1Since] = useState(null);
  const [slot2Since, setSlot2Since] = useState(null);
  const [barrierOpen, setBarrierOpen] = useState(false);
  const [totalEntries, setTotalEntries] = useState(0);
  const [lastUpdate, setLastUpdate] = useState(formatTime());

  const [occupancyHistory, setOccupancyHistory] = useState([0, 0, 0]);
  const [trainedModel, setTrainedModel] = useState(null);
  const [sensorHistory, setSensorHistory] = useState([{ time: formatTime(), s1: 37, s2: 40.2 }]);
  const [logs, setLogs] = useState([{ id: 1, msg: 'ParkAI React Command Center başlatıldı', time: formatTime(), type: 'info' }]);
  const [toasts, setToasts] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([
    { id: 1, sender: 'bot', text: 'Merhaba! Ben ParkAI. Canlı otopark doluluğu, sensör mesafeleri veya saatlik tahminler hakkında soru sorabilirsin.' }
  ]);

  const csvRowsRef = useRef([['Zaman', 'Sensor1_cm', 'Sensor2_cm', 'Park1', 'Park2', 'Doluluk_%', 'Bariyer']]);
  const prevRef = useRef({ s1: false, s2: false, barrier: false });
  const simStepRef = useRef(0);

  const occupancy = useMemo(() => {
    const count = (slot1Occupied ? 1 : 0) + (slot2Occupied ? 1 : 0);
    return Math.round((count / 2) * 100);
  }, [slot1Occupied, slot2Occupied]);

  const ai = useMemo(
    () =>
      analyzeParking({
        sensor1,
        sensor2,
        slot1Occupied,
        slot2Occupied,
        occupancy,
        threshold: config.threshold,
        occupancyHistory,
        trainedModel
      }),
    [sensor1, sensor2, slot1Occupied, slot2Occupied, occupancy, config.threshold, occupancyHistory, trainedModel]
  );

  const addToast = (text, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const addLog = (msg, type = 'info') => {
    setLogs((prev) => [{ id: Date.now() + Math.random(), msg, time: formatTime(), type }, ...prev].slice(0, 30));
  };

  const applyReading = ({ s1, s2, occ1, occ2, barrier }) => {
    const nextOcc1 = occ1 !== undefined ? occ1 : s1 < config.threshold;
    const nextOcc2 = occ2 !== undefined ? occ2 : s2 < config.threshold;
    const nextBarrier = barrier !== undefined ? barrier : barrierOpen;
    const nextOccPct = Math.round((((nextOcc1 ? 1 : 0) + (nextOcc2 ? 1 : 0)) / 2) * 100);

    if (prevRef.current.s1 !== nextOcc1) {
      if (nextOcc1) {
        setSlot1Since(Date.now());
        setTotalEntries((n) => n + 1);
        addToast(`Park Yeri 01 DOLU (${s1.toFixed(1)} cm) — LED Yandı`, 'danger');
        addLog(`Park Yeri 01 DOLU (${s1.toFixed(1)} cm) — LED Yandı`, 'danger');
      } else {
        setSlot1Since(null);
        addToast('Park Yeri 01 BOŞALDI — LED Söndü', 'success');
        addLog(`Park Yeri 01 BOŞALDI (${s1.toFixed(1)} cm) — LED Söndü`, 'success');
      }
    }

    if (prevRef.current.s2 !== nextOcc2) {
      if (nextOcc2) {
        setSlot2Since(Date.now());
        setTotalEntries((n) => n + 1);
        addToast(`Park Yeri 02 DOLU (${s2.toFixed(1)} cm) — LED Yandı`, 'danger');
        addLog(`Park Yeri 02 DOLU (${s2.toFixed(1)} cm) — LED Yandı`, 'danger');
      } else {
        setSlot2Since(null);
        addToast('Park Yeri 02 BOŞALDI — LED Söndü', 'success');
        addLog(`Park Yeri 02 BOŞALDI (${s2.toFixed(1)} cm) — LED Söndü`, 'success');
      }
    }

    if (prevRef.current.barrier !== nextBarrier) {
      addLog(nextBarrier ? 'Giriş bariyeri AÇILDI' : 'Giriş bariyeri KAPANDI', 'warn');
      addToast(nextBarrier ? 'Giriş Bariyeri Açıldı' : 'Giriş Bariyeri Kapandı', 'warn');
    }

    prevRef.current = { s1: nextOcc1, s2: nextOcc2, barrier: nextBarrier };

    setSensor1(s1);
    setSensor2(s2);
    setSlot1Occupied(nextOcc1);
    setSlot2Occupied(nextOcc2);
    setBarrierOpen(nextBarrier);
    setLastUpdate(formatTime());

    setOccupancyHistory((prev) => [...prev.slice(-29), nextOccPct]);
    setSensorHistory((prev) => [
      ...prev.slice(-19),
      { time: formatTime(), s1: Number(s1.toFixed(1)), s2: Number(s2.toFixed(1)) }
    ]);

    csvRowsRef.current.push([
      new Date().toISOString(),
      s1.toFixed(2),
      s2.toFixed(2),
      nextOcc1 ? 'dolu' : 'bos',
      nextOcc2 ? 'dolu' : 'bos',
      nextOccPct,
      nextBarrier ? 'acik' : 'kapali'
    ]);
  };

  // Canlı saat & park süresi sayacı
  useEffect(() => {
    const id = setInterval(() => {
      setClock(formatTime());
      setNowTs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Otomatik trafik simülasyonu
  useEffect(() => {
    if (!autoSim || mode !== 'sim') return;
    const id = setInterval(() => {
      const sc = SIM_SCENARIOS[simStepRef.current % SIM_SCENARIOS.length];
      simStepRef.current += 1;
      applyReading({
        s1: Math.max(2, sc.s1 + (Math.random() - 0.5) * 1.4),
        s2: Math.max(2, sc.s2 + (Math.random() - 0.5) * 1.4),
        barrier: sc.barrier
      });
    }, 2400);
    return () => clearInterval(id);
  }, [autoSim, mode, config.threshold]);

  // Canlı Backend API (smart-parking-server) polling
  useEffect(() => {
    if (mode !== 'backend') return;
    const base = (config.backendUrl || 'http://localhost:3000').replace(/\/+$/, '');
    let active = true;

    const loadHistoryAndTrain = async () => {
      try {
        const res = await fetch(`${base}/api/parking/history`);
        if (res.ok) {
          const rows = await res.json();
          if (active && Array.isArray(rows) && rows.length > 0) {
            const ordered = [...rows].reverse();
            setOccupancyHistory(ordered.map((r) => Number(r.doluluk_orani) || 0));
            setSensorHistory(
              ordered.map((r) => ({
                time: r.kayit_zamani ? formatTime(new Date(r.kayit_zamani)) : formatTime(),
                s1: Number(r.sensor_1_mesafe) || 0,
                s2: Number(r.sensor_2_mesafe) || 0
              }))
            );
          }
        }
      } catch {
        // Geçmiş alınamazsa canlı polling devam eder
      }

      try {
        const dsRes = await fetch(`${base}/api/parking/dataset?limit=10000`);
        if (!dsRes.ok) return;
        const ds = await dsRes.json();
        if (!active || !Array.isArray(ds.veriler) || ds.veriler.length === 0) return;
        const model = trainModelFromDataset(ds.veriler);
        if (model) {
          setTrainedModel(model);
          setTotalEntries(model.todayEntries);
          addLog(`AI modeli ${model.totalSamples.toLocaleString('tr-TR')} gerçek kayıtla eğitildi (Bugün ${model.todayEntries} giriş)`, 'success');
          addToast(`ML Modeli ${model.totalSamples.toLocaleString('tr-TR')} kayıtla eğitildi!`, 'success');
        }
      } catch {
        // Dataset alınamazsa varsayılan profil kullanılır
      }
    };

    const fetchBackend = async () => {
      try {
        const res = await fetch(`${base}/api/parking`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json();
        if (!active) return;

        const s1 = Number(d.sensor_1_mesafe ?? sensor1);
        const s2 = Number(d.sensor_2_mesafe ?? sensor2);
        const occ1 = parseOccupied(d.park_yeri_1, s1, config.threshold);
        const occ2 = parseOccupied(d.park_yeri_2, s2, config.threshold);
        const barrier = parseBarrier(d.bariyer_durumu);

        setConnStatus({ kind: 'online', text: 'Backend Bağlı' });
        applyReading({ s1, s2, occ1, occ2, barrier });
      } catch (err) {
        if (!active) return;
        setConnStatus({ kind: 'error', text: 'Backend Hatası' });
        addLog(`Backend API hatası: ${err.message}`, 'danger');
      }
    };

    setConnStatus({ kind: 'online', text: 'Backend Bağlanıyor...' });
    loadHistoryAndTrain();
    fetchBackend();
    const id = setInterval(fetchBackend, 2000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [mode, config.backendUrl, config.threshold]);

  // Canlı Blynk polling
  useEffect(() => {
    if (mode !== 'blynk') return;
    if (!config.token) {
      setConnStatus({ kind: 'error', text: 'Token Eksik' });
      setSettingsOpen(true);
      return;
    }

    let active = true;
    const fetchBlynk = async () => {
      const base = config.server.replace(/\/+$/, '');
      const p = config.pins;
      const queryPins = [p.slot1, p.slot2, p.sensor1, p.sensor2, p.occupancy, p.barrier]
        .filter(Boolean)
        .map((pin) => encodeURIComponent(pin.trim()))
        .join('&');

      try {
        const res = await fetch(`${base}/external/api/get?token=${encodeURIComponent(config.token)}&${queryPins}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!active) return;

        const s1 = Number(data[p.sensor1] ?? sensor1);
        const s2 = Number(data[p.sensor2] ?? sensor2);
        const occ1 = parseOccupied(data[p.slot1], s1, config.threshold);
        const occ2 = parseOccupied(data[p.slot2], s2, config.threshold);
        const barrier = data[p.barrier] !== undefined ? parseBarrier(data[p.barrier]) : barrierOpen;

        setConnStatus({ kind: 'online', text: 'Blynk Bağlı' });
        applyReading({ s1, s2, occ1, occ2, barrier });
      } catch (err) {
        if (!active) return;
        setConnStatus({ kind: 'error', text: 'Bağlantı Hatası' });
        addLog(`Blynk hatası: ${err.message}`, 'danger');
      }
    };

    setConnStatus({ kind: 'online', text: 'Blynk Bağlanıyor...' });
    fetchBlynk();
    const id = setInterval(fetchBlynk, 2000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [mode, config]);

  const handleSaveConfig = (next) => {
    setConfig(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSettingsOpen(false);
    addLog(`Ayarlar kaydedildi (LED Eşik: < ${next.threshold} cm)`, 'success');
    addToast('Blynk ayarları kaydedildi', 'success');
  };

  const handleToggleBarrier = async () => {
    const next = !barrierOpen;
    applyReading({ s1: sensor1, s2: sensor2, barrier: next });
    if (mode === 'blynk' && config.token && config.pins.barrier) {
      const base = config.server.replace(/\/+$/, '');
      try {
        await fetch(
          `${base}/external/api/update?token=${encodeURIComponent(config.token)}&${encodeURIComponent(config.pins.barrier)}=${next ? 'acik' : 'kapali'}`
        );
      } catch {
        addLog('Blynk bariyer komutu gönderilemedi', 'warn');
      }
    }
  };

  const handleExportCsv = () => {
    const content = csvRowsRef.current.map((r) => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `otopark_telemetri_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('ML eğitim verisi (CSV) indirildi', 'success');
  };

  const askAi = (question) => {
    const q = question.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const freeCount = (slot1Occupied ? 0 : 1) + (slot2Occupied ? 0 : 1);

    let reply = '';
    if (lower.includes('boş') || lower.includes('bos') || lower.includes('yer') || lower.includes('müsait')) {
      if (freeCount === 0) {
        reply = `Şu an otopark %100 dolu, boş yer yok. AI tahminine göre sonraki saat doluluk %${ai.nextHourPrediction} olacak.`;
      } else {
        const list = [!slot1Occupied && 'Park Yeri 01', !slot2Occupied && 'Park Yeri 02'].filter(Boolean).join(' ve ');
        reply = `Evet, şu an ${freeCount} boş yer var (${list}). Anlık doluluk %${occupancy}.`;
      }
    } else if (lower.includes('yoğun') || lower.includes('yogun') || lower.includes('saat') || lower.includes('tahmin')) {
      reply = `En yoğun saat ${ai.peakHourStr} (%${ai.peakVal}) olarak öngörülüyor. Sonraki saat tahmini %${ai.nextHourPrediction} (Güven: %${ai.confidence}).`;
    } else if (lower.includes('bariyer') || lower.includes('sensör') || lower.includes('sensor') || lower.includes('durum')) {
      reply = `Bariyer ${barrierOpen ? 'AÇIK' : 'KAPALI'}. Sensör 1: ${sensor1.toFixed(1)} cm, Sensör 2: ${sensor2.toFixed(1)} cm. Sistem sağlığı: ${ai.anomaly.message}.`;
    } else {
      reply = `Özet: Doluluk %${occupancy}, boş yer ${freeCount}/2, bariyer ${barrierOpen ? 'açık' : 'kapalı'}. AI sonraki saat tahmini: %${ai.nextHourPrediction}.`;
    }

    setChatMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: 'user', text: q },
      { id: Date.now() + 1, sender: 'bot', text: reply }
    ]);
    setChatInput('');
  };

  const freeCount = (slot1Occupied ? 0 : 1) + (slot2Occupied ? 0 : 1);
  const currentHour = new Date().getHours();

  return (
    <div className="relative min-h-screen bg-[#050816] text-slate-100">
      <div className="bg-cyber-grid pointer-events-none fixed inset-0 z-0" />
      <div className="pointer-events-none fixed -top-28 -right-24 z-0 h-96 w-96 rounded-full bg-blue-600/20 blur-[110px]" />
      <div className="pointer-events-none fixed -bottom-32 left-40 z-0 h-96 w-96 rounded-full bg-purple-600/20 blur-[110px]" />

      <div className="relative z-10 grid min-h-screen grid-cols-1 lg:grid-cols-[250px_1fr]">
        {/* Sol Sidebar */}
        <aside className="flex flex-col gap-6 border-b border-slate-800/80 bg-[#090d1c]/90 p-5 backdrop-blur-xl lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-sky-400 text-white shadow-lg shadow-sky-500/30">
              <Car className="h-6 w-6" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight">ParkAI</div>
              <div className="text-[11px] font-semibold text-sky-400">React IoT Command</div>
            </div>
          </div>

          <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
            {[
              ['#parking', 'Dijital İkiz', Car],
              ['#ai', 'Yapay Zeka', Bot]
            ].map(([href, label, Icon]) => (
              <a
                key={href}
                href={href}
                className="flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-400 transition hover:bg-sky-500/10 hover:text-white"
              >
                <Icon className="h-4 w-4 text-sky-400" />
                {label}
              </a>
            ))}
          </nav>

          <div className="mt-auto hidden flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:flex">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400">
              <Cpu className="h-3.5 w-3.5" /> Donanım Durumu
            </div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>Kontrolcü</span><strong className="font-mono text-slate-200">ESP8266</strong>
            </div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>Sensörler</span><strong className="font-mono text-slate-200">2× HC-SR04</strong>
            </div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>LED Eşiği</span><strong className="font-mono text-amber-400">&lt; {config.threshold} cm</strong>
            </div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>Saat</span><strong className="font-mono text-slate-200">{clock}</strong>
            </div>
          </div>

          <button
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-blue-600/20 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-600/35"
          >
            <Settings className="h-4 w-4" /> Blynk &amp; Pin Ayarları
          </button>
        </aside>

        {/* Ana İçerik */}
        <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 p-5 lg:p-7">
          {/* Topbar */}
          <header id="overview" className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">Akıllı Otopark Kontrol Merkezi</h1>
              <p className="text-xs text-slate-400 sm:text-sm">
                ESP8266 ultrasonik sensörler, otomatik LED/bariyer kontrolü ve yapay zeka doluluk tahmini
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
                <button
                  onClick={() => {
                    setMode('sim');
                    setConnStatus({ kind: 'sim', text: 'Simülasyon Aktif' });
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    mode === 'sim' ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Simülasyon
                </button>
                <button
                  onClick={() => {
                    setAutoSim(false);
                    setMode('backend');
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    mode === 'backend' ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Backend API
                </button>
                <button
                  onClick={() => {
                    setAutoSim(false);
                    setMode('blynk');
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    mode === 'blynk' ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Canlı Blynk
                </button>
              </div>

              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold ${
                  connStatus.kind === 'online'
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                    : connStatus.kind === 'error'
                    ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                    : 'border-sky-500/30 bg-sky-500/15 text-sky-400'
                }`}
              >
                {connStatus.kind === 'error' ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
                <span>{connStatus.text}</span>
              </div>
            </div>
          </header>

          {/* 1. EN ÜST: TAM GENİŞLİK OTOPARK DİJİTAL İKİZİ */}
          <section id="parking" className="w-full rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Canlı Otopark Dijital İkizi</h2>
                <p className="text-xs text-slate-400">Ultrasonik sensörler, otomatik LED uyarıları ve giriş bariyeri tam ekran görünümde</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className={`rounded-full border px-3.5 py-1 font-mono text-xs font-extrabold ${
                    freeCount === 0
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {freeCount === 0
                    ? '⛔ OTOPARK TAM DOLU'
                    : !slot1Occupied && !slot2Occupied
                    ? (trainedModel?.sensor1Health ?? 100) >= (trainedModel?.sensor2Health ?? 100)
                      ? '➜ PARK YERİ 01 ÖNERİLİR'
                      : '➜ PARK YERİ 02 ÖNERİLİR'
                    : !slot1Occupied
                    ? '➜ PARK YERİ 01 MÜSAİT'
                    : '➜ PARK YERİ 02 MÜSAİT'}
                </div>
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 font-mono text-[11px] text-sky-300">
                  Son veri: {lastUpdate}
                </span>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-sky-500/20 bg-gradient-to-b from-[#090f1f] to-[#0d152a] p-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <ParkingBay
                  id={1}
                  occupied={slot1Occupied}
                  distance={sensor1}
                  threshold={config.threshold}
                  timerText={slot1Since ? formatDuration(nowTs - slot1Since) : '00:00:00'}
                  accent="sky"
                />
                <ParkingBay
                  id={2}
                  occupied={slot2Occupied}
                  distance={sensor2}
                  threshold={config.threshold}
                  timerText={slot2Since ? formatDuration(nowTs - slot2Since) : '00:00:00'}
                  accent="purple"
                />
              </div>

              {/* Giriş Bariyeri */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/75 px-5 py-3">
                <span className="font-mono text-xs tracking-widest text-slate-400">➜ GİRİŞ YOLU ➜</span>
                <div className="flex items-center gap-2.5">
                  <div className="grid h-6 w-6 place-items-center rounded-md bg-slate-700">
                    <span className={`h-2.5 w-2.5 rounded-full ${barrierOpen ? 'bg-emerald-500 shadow-[0_0_10px_#22c55e]' : 'bg-rose-500 shadow-[0_0_10px_#ef4444]'}`} />
                  </div>
                  <div
                    className="h-2.5 w-36 origin-left rounded-full transition-transform duration-300"
                    style={{
                      background: 'repeating-linear-gradient(-45deg, #ef4444, #ef4444 10px, #f8fafc 10px, #f8fafc 20px)',
                      transform: barrierOpen ? 'rotate(-50deg)' : 'rotate(0deg)'
                    }}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-200">{barrierOpen ? 'Bariyer Açık' : 'Bariyer Kapalı'}</span>
                  <button
                    onClick={handleToggleBarrier}
                    className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
                  >
                    Aç / Kapat
                  </button>
                </div>
              </div>
            </div>

            {/* Simülasyon Kontrolleri (Yalnızca Simülasyon Modunda) */}
            {mode === 'sim' && (
              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-400">Simülasyon Kontrol Paneli</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setAutoSim((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition ${
                        autoSim ? 'bg-rose-600 hover:bg-rose-700' : 'bg-gradient-to-r from-blue-600 to-sky-500 hover:opacity-95'
                      }`}
                    >
                      {autoSim ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {autoSim ? 'Durdur' : 'Otomatik Trafik'}
                    </button>
                    <button onClick={() => applyReading({ s1: 37, s2: 40, barrier: false })} className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700">Tümü Boş</button>
                    <button onClick={() => applyReading({ s1: 8, s2: 40, barrier: false })} className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700">1 Dolu</button>
                    <button onClick={() => applyReading({ s1: 7, s2: 9, barrier: false })} className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700">Tam Dolu</button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>Sensör 1 Mesafe</span>
                      <strong className="font-mono text-white">{sensor1.toFixed(1)} cm</strong>
                    </div>
                    <input type="range" min="2" max="100" value={Math.min(100, Math.max(2, Math.round(sensor1)))} onChange={(e) => applyReading({ s1: Number(e.target.value), s2: sensor2 })} className="w-full accent-sky-400" />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>Sensör 2 Mesafe</span>
                      <strong className="font-mono text-white">{sensor2.toFixed(1)} cm</strong>
                    </div>
                    <input type="range" min="2" max="100" value={Math.min(100, Math.max(2, Math.round(sensor2)))} onChange={(e) => applyReading({ s1: sensor1, s2: Number(e.target.value) })} className="w-full accent-purple-400" />
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* 2. ÖZET KPI GÖSTERGELERİ */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <RadialGauge
              value={occupancy}
              max={100}
              label="Otopark Doluluk"
              unit="%"
              badgeText={freeCount === 0 ? 'Tam Dolu' : `${freeCount} / 2 Boş`}
              badgeTone={freeCount === 0 ? 'red' : freeCount === 1 ? 'amber' : 'green'}
              subtitle="Anlık kapasite durumu"
              strokeColor={occupancy >= 100 ? '#ef4444' : occupancy >= 50 ? '#f59e0b' : '#22c55e'}
            />

            <RadialGauge
              value={sensor1}
              max={100}
              label="Sensör 1 Mesafe"
              unit="cm"
              badgeText={slot1Occupied ? 'Park 1 Dolu' : 'Park 1 Boş'}
              badgeTone={slot1Occupied ? 'red' : 'green'}
              subtitle={slot1Occupied ? 'Kırmızı LED Yanıyor' : 'LED Sönük'}
              strokeColor={slot1Occupied ? '#ef4444' : '#38bdf8'}
            />

            <RadialGauge
              value={sensor2}
              max={100}
              label="Sensör 2 Mesafe"
              unit="cm"
              badgeText={slot2Occupied ? 'Park 2 Dolu' : 'Park 2 Boş'}
              badgeTone={slot2Occupied ? 'red' : 'green'}
              subtitle={slot2Occupied ? 'Kırmızı LED Yanıyor' : 'LED Sönük'}
              strokeColor={slot2Occupied ? '#ef4444' : '#a855f7'}
            />

            <div className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 backdrop-blur-xl shadow-lg">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-400">AI Sonraki Saat</div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="font-mono text-2xl font-extrabold text-white">{ai.nextHourPrediction}%</span>
                    <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-400">{ai.trendLabel}</span>
                  </div>
                </div>
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-400 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/40">AI</div>
              </div>
              <div className="my-2.5 h-px bg-slate-800" />
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-400"><span>Bugün Giriş</span><strong className="font-mono text-slate-200">{totalEntries} Araç</strong></div>
                <div className="flex justify-between text-slate-400"><span>Model Güveni</span><strong className="font-mono text-sky-400">%{ai.confidence}</strong></div>
                <div className="flex justify-between text-slate-400">
                  <span>Sensör Sağlığı</span>
                  <strong className={`inline-flex items-center gap-1 ${ai.anomaly.hasAnomaly ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {ai.anomaly.hasAnomaly ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                    {ai.anomaly.hasAnomaly ? 'Anomali' : 'Normal'}
                  </strong>
                </div>
              </div>
            </div>
          </section>

          {/* 3. BÜYÜK ÖNEMLİ İSTATİSTİKLER: ORT. DOLULUK, LED AKTİF, ORT. PARK & SENSÖR SAĞLIĞI */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Bugün Ortalama Doluluk</div>
              <div className="mt-2 font-mono text-4xl font-extrabold text-white">
                %{trainedModel?.todayAvgOccupancy ?? occupancy}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {trainedModel ? `${trainedModel.totalSamples.toLocaleString('tr-TR')} gerçek kayıttan hesaplandı` : 'Canlı anlık ortalama'}
              </div>
            </article>

            <article className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">LED Aktif Çalışma Süresi</div>
              <div className="mt-2 font-mono text-4xl font-extrabold text-amber-400">
                {trainedModel?.ledActiveMinutes ?? 0} <span className="text-xl font-bold">dk</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">Bugün dolu uyarısı için toplam LED yanma süresi</div>
            </article>

            <article className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Ortalama Park Süresi</div>
              <div className="mt-2 font-mono text-4xl font-extrabold text-sky-400">
                {trainedModel?.avgDwellSeconds
                  ? `${Math.floor(trainedModel.avgDwellSeconds / 60)}dk ${trainedModel.avgDwellSeconds % 60}sn`
                  : '--'}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {trainedModel?.dwellSampleCount
                  ? `${trainedModel.dwellSampleCount} gerçek park oturumu ortalaması`
                  : 'Backend API modunda gerçek oturumlardan hesaplanır'}
              </div>
            </article>
          </section>

          {/* 4. TAM ENİNE: YAPAY ZEKA (AI) TAHMİN MERKEZİ */}
          <section id="ai" className="w-full rounded-2xl border border-slate-800/80 bg-slate-900/75 p-6 backdrop-blur-xl shadow-xl">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Yapay Zeka (AI) Tahmin Merkezi</h2>
                <p className="text-xs text-slate-400">Gerçek PostgreSQL verisiyle eğitilmiş 6 saatlik doluluk öngörüsü ve 24 saatlik yoğunluk haritası</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold ${
                  ai.isTrained
                    ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                    : 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
                }`}
              >
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                {ai.isTrained ? `ML EĞİTİLDİ (${ai.trainedSamples.toLocaleString('tr-TR')} KAYIT)` : 'AI ENGINE'}
              </span>
            </div>

            <div className="mb-5 rounded-xl border border-sky-500/30 bg-gradient-to-r from-blue-600/15 to-purple-600/15 p-4">
              <div className="mb-1 text-xs font-bold uppercase tracking-wider text-sky-400">Akıllı Sistem Kararı</div>
              <p className="text-sm leading-relaxed text-slate-100">{ai.recommendation}</p>
            </div>

            <div className="mb-5 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={ai.forecast}>
                  <defs>
                    <linearGradient id="aiGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="hour" stroke="#94a3b8" fontSize={12} />
                  <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12, fontSize: 12 }} formatter={(v) => [`%${v}`, 'Tahmini Doluluk']} />
                  <Area type="monotone" dataKey="tahmin" stroke="#38bdf8" strokeWidth={2.5} fill="url(#aiGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="border-t border-slate-800 pt-4">
              <div className="mb-2.5 flex items-center justify-between text-xs text-slate-400">
                <span>24 Saatlik AI Yoğunluk Isı Haritası</span>
                <span className="font-mono font-semibold text-sky-400">En Yoğun Saat: {ai.peakHourStr} (%{ai.peakVal})</span>
              </div>
              <div className="grid grid-cols-12 gap-1.5 sm:grid-cols-24">
                {(ai.hourlyProfile || DEFAULT_HOURLY_PROFILE).map((val, h) => (
                  <div
                    key={h}
                    title={`${String(h).padStart(2, '0')}:00 — Tahmini %${val}`}
                    className={`rounded-md py-1.5 text-center font-mono text-[11px] font-semibold transition hover:scale-105 ${
                      val >= 75 ? 'bg-rose-500/50' : val >= 40 ? 'bg-amber-500/40' : 'bg-emerald-500/30'
                    } ${h === currentHour ? 'ring-2 ring-sky-400' : ''}`}
                  >
                    {String(h).padStart(2, '0')}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 5. TAM ENİNE: CANLI ULTRASONİK TELEMETRİ */}
          <section id="telemetry" className="w-full rounded-2xl border border-slate-800/80 bg-slate-900/75 p-6 backdrop-blur-xl shadow-xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-white">Canlı Ultrasonik Telemetri</h2>
                <p className="text-xs text-slate-400">Son 20 sensör ölçümünün cm cinsinden anlık zaman serisi</p>
              </div>
              <button
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> CSV İndir (ML Verisi)
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sensorHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `${v}cm`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12, fontSize: 12 }} />
                  <Line type="monotone" dataKey="s1" name="Sensör 1 (cm)" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="s2" name="Sensör 2 (cm)" stroke="#a855f7" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 6. DONANIM SAĞLIĞI & SİSTEM OLAY GÜNLÜĞÜ */}
          <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <article className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">HC-SR04 Sensör Sağlık &amp; Kararlılık</h2>
                  <p className="text-xs text-slate-400">Hatalı okuma oranı ve mesafe titreşimi (jitter) analizi</p>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  {trainedModel ? `${trainedModel.totalSamples.toLocaleString('tr-TR')} örnek` : 'Canlı'}
                </span>
              </div>
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="text-slate-300">HC-SR04 #1 Sağlık (Jitter: ±{trainedModel?.s1Jitter ?? 0} cm)</span>
                    <strong className="font-mono text-emerald-400">%{trainedModel?.sensor1Health ?? 99}</strong>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-gradient-to-r from-sky-400 to-emerald-400" style={{ width: `${trainedModel?.sensor1Health ?? 99}%` }} />
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="text-slate-300">HC-SR04 #2 Sağlık (Jitter: ±{trainedModel?.s2Jitter ?? 0} cm)</span>
                    <strong className="font-mono text-purple-300">%{trainedModel?.sensor2Health ?? 99}</strong>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-gradient-to-r from-purple-400 to-emerald-400" style={{ width: `${trainedModel?.sensor2Health ?? 99}%` }} />
                  </div>
                </div>
              </div>
            </article>

            <article className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-xl shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Sistem Olay Günlüğü</h2>
                  <p className="text-xs text-slate-400">Giriş, çıkış, LED ve bariyer kayıtları</p>
                </div>
                <button
                  onClick={() => setLogs([])}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Temizle
                </button>
              </div>
              <ul className="flex max-h-44 flex-col gap-2 overflow-y-auto">
                {logs.map((l) => (
                  <li
                    key={l.id}
                    className={`flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-3 py-2 text-xs border-l-4 ${
                      l.type === 'danger'
                        ? 'border-l-rose-500'
                        : l.type === 'success'
                        ? 'border-l-emerald-500'
                        : l.type === 'warn'
                        ? 'border-l-amber-500'
                        : 'border-l-sky-500'
                    }`}
                  >
                    <span className="text-slate-200">{l.msg}</span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">{l.time}</span>
                  </li>
                ))}
              </ul>
            </article>
          </section>
        </main>
      </div>

      {/* Toast Bildirimleri */}
      <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-xs font-semibold text-white shadow-2xl backdrop-blur border-l-4 ${
              t.type === 'danger'
                ? 'border-l-rose-500'
                : t.type === 'success'
                ? 'border-l-emerald-500'
                : t.type === 'warn'
                ? 'border-l-amber-500'
                : 'border-l-sky-500'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      <BlynkSettingsModal
        open={settingsOpen}
        config={config}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveConfig}
      />
    </div>
  );
}
