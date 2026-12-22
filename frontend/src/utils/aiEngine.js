export const DEFAULT_HOURLY_PROFILE = [
  15, 10, 8, 8, 10, 18, 32, 55, 78, 88, 92, 95,
  90, 85, 82, 80, 86, 94, 88, 74, 58, 42, 28, 20
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * PostgreSQL /api/parking/dataset kayıtlarından gerçek saatlik doluluk modeli eğitir.
 */
export function trainModelFromDataset(records) {
  if (!Array.isArray(records) || records.length === 0) return null;

  const sums = new Array(24).fill(0);
  const counts = new Array(24).fill(0);
  let totalSum = 0;
  let validCount = 0;

  for (const row of records) {
    const occ = Number(row.doluluk_orani);
    const ts = row.kayit_zamani ? new Date(row.kayit_zamani) : null;
    if (Number.isNaN(occ) || !ts || Number.isNaN(ts.getTime())) continue;
    const h = ts.getHours();
    sums[h] += clamp(occ, 0, 100);
    counts[h] += 1;
    totalSum += clamp(occ, 0, 100);
    validCount += 1;
  }

  if (validCount === 0) return null;
  const globalAvg = totalSum / validCount;

  // Her saat için öğrenilmiş ortalama; verisi olmayan saatleri komşulardan interpole et
  const hourlyProfile = new Array(24).fill(0).map((_, h) => {
    if (counts[h] > 0) return Math.round(sums[h] / counts[h]);
    return null;
  });

  for (let h = 0; h < 24; h++) {
    if (hourlyProfile[h] !== null) continue;
    let prev = null;
    let next = null;
    for (let d = 1; d < 24; d++) {
      if (prev === null && hourlyProfile[(h - d + 24) % 24] !== null) prev = hourlyProfile[(h - d + 24) % 24];
      if (next === null && hourlyProfile[(h + d) % 24] !== null) next = hourlyProfile[(h + d) % 24];
      if (prev !== null && next !== null) break;
    }
    hourlyProfile[h] = Math.round(prev !== null && next !== null ? (prev + next) / 2 : globalAvg);
  }

  const coveredHours = counts.filter((c) => c > 0).length;

  // Bugünkü gerçek araç giriş sayısını, ortalama park süresini, LED çalışma süresini ve sensör sağlığını hesapla
  const todayStr = new Date().toDateString();
  let todayEntries = 0;
  let todayOccSum = 0;
  let todayOccCount = 0;
  let ledActiveMs = 0;

  const dwellDurationsSec = [];
  let s1Start = null;
  let s2Start = null;
  let prevP1 = null;
  let prevP2 = null;
  let prevTs = null;

  let s1Outliers = 0;
  let s2Outliers = 0;
  let s1DiffSum = 0;
  let s2DiffSum = 0;
  let diffCount = 0;
  let lastS1 = null;
  let lastS2 = null;

  for (const row of records) {
    const ts = row.kayit_zamani ? new Date(row.kayit_zamani) : null;
    if (!ts || Number.isNaN(ts.getTime())) continue;
    const ms = ts.getTime();
    const p1 = String(row.park_yeri_1 || '').toLowerCase().includes('dolu');
    const p2 = String(row.park_yeri_2 || '').toLowerCase().includes('dolu');
    const d1 = Number(row.sensor_1_mesafe);
    const d2 = Number(row.sensor_2_mesafe);

    if (Number.isNaN(d1) || d1 < 0 || d1 > 400) s1Outliers += 1;
    if (Number.isNaN(d2) || d2 < 0 || d2 > 400) s2Outliers += 1;
    if (lastS1 !== null && !Number.isNaN(d1) && !Number.isNaN(d2)) {
      s1DiffSum += Math.min(30, Math.abs(d1 - lastS1));
      s2DiffSum += Math.min(30, Math.abs(d2 - lastS2));
      diffCount += 1;
    }
    lastS1 = d1;
    lastS2 = d2;

    // Park süresi (dwell time) hesaplama
    if (p1 && s1Start === null) s1Start = ms;
    if (!p1 && s1Start !== null) {
      const sec = (ms - s1Start) / 1000;
      if (sec >= 3 && sec <= 14400) dwellDurationsSec.push(sec);
      s1Start = null;
    }
    if (p2 && s2Start === null) s2Start = ms;
    if (!p2 && s2Start !== null) {
      const sec = (ms - s2Start) / 1000;
      if (sec >= 3 && sec <= 14400) dwellDurationsSec.push(sec);
      s2Start = null;
    }

    // Bugünkü istatistikler
    if (ts.toDateString() === todayStr) {
      todayOccSum += clamp(Number(row.doluluk_orani) || 0, 0, 100);
      todayOccCount += 1;
      if (prevP1 === false && p1 === true) todayEntries += 1;
      if (prevP2 === false && p2 === true) todayEntries += 1;
      if (prevTs !== null && (p1 || p2)) {
        const dt = ms - prevTs;
        if (dt > 0 && dt < 60000) ledActiveMs += dt;
      }
    }
    prevP1 = p1;
    prevP2 = p2;
    prevTs = ms;
  }

  const avgDwellSeconds = dwellDurationsSec.length > 0
    ? Math.round(dwellDurationsSec.reduce((a, b) => a + b, 0) / dwellDurationsSec.length)
    : 0;

  const s1Jitter = diffCount > 0 ? s1DiffSum / diffCount : 0;
  const s2Jitter = diffCount > 0 ? s2DiffSum / diffCount : 0;
  const sensor1Health = Math.round(clamp(100 - (s1Outliers / validCount) * 100 - s1Jitter * 0.9, 40, 100));
  const sensor2Health = Math.round(clamp(100 - (s2Outliers / validCount) * 100 - s2Jitter * 0.9, 40, 100));

  return {
    hourlyProfile,
    hourCounts: counts,
    coveredHours,
    totalSamples: validCount,
    todayEntries,
    todayAvgOccupancy: todayOccCount > 0 ? Math.round(todayOccSum / todayOccCount) : Math.round(globalAvg),
    ledActiveMinutes: Number((ledActiveMs / 60000).toFixed(1)),
    avgDwellSeconds,
    dwellSampleCount: dwellDurationsSec.length,
    sensor1Health,
    sensor2Health,
    s1Jitter: Number(s1Jitter.toFixed(2)),
    s2Jitter: Number(s2Jitter.toFixed(2)),
    avgOccupancy: Math.round(globalAvg),
    trainedAt: new Date()
  };
}

function detectAnomalies(s1, s2) {
  const issues = [];
  if (Number.isNaN(s1) || s1 < 0 || s1 > 400) issues.push('Sensör 1 aralık dışında');
  if (Number.isNaN(s2) || s2 < 0 || s2 > 400) issues.push('Sensör 2 aralık dışında');
  return {
    hasAnomaly: issues.length > 0,
    message: issues.length > 0 ? issues.join(' • ') : 'Normal'
  };
}

function computeTrend(history) {
  if (!history || history.length < 3) return { slope: 0, label: 'Stabil' };
  const recent = history.slice(-8);
  const n = recent.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += recent[i];
    sumXY += i * recent[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  if (slope > 2.2) return { slope, label: 'Hızlı Artış' };
  if (slope > 0.6) return { slope, label: 'Artış Eğilimi' };
  if (slope < -2.2) return { slope, label: 'Hızlı Azalış' };
  if (slope < -0.6) return { slope, label: 'Azalış Eğilimi' };
  return { slope, label: 'Stabil' };
}

export function analyzeParking({
  sensor1,
  sensor2,
  slot1Occupied,
  slot2Occupied,
  occupancy,
  threshold,
  occupancyHistory,
  trainedModel
}) {
  const profile = trainedModel?.hourlyProfile || DEFAULT_HOURLY_PROFILE;
  const isTrained = Boolean(trainedModel?.totalSamples);
  const currentHour = new Date().getHours();
  const trend = computeTrend(occupancyHistory);
  const anomaly = detectAnomalies(sensor1, sensor2);

  const forecast = [];
  const baseCurrent = profile[currentHour];
  const liveOffset = occupancy - baseCurrent;

  let peakVal = -1;
  let peakHourStr = `${String(currentHour).padStart(2, '0')}:00`;

  for (let h = 1; h <= 6; h++) {
    const targetHour = (currentHour + h) % 24;
    const hour = `${String(targetHour).padStart(2, '0')}:00`;
    const decay = Math.pow(0.65, h);
    const trendBoost = clamp(trend.slope * (3.0 / h), -15, 15);
    const predicted = Math.round(clamp(profile[targetHour] + liveOffset * decay + trendBoost, 0, 100));
    forecast.push({ hour, tahmin: predicted });
    if (predicted > peakVal) {
      peakVal = predicted;
      peakHourStr = hour;
    }
  }

  const nextHourPrediction = forecast[0].tahmin;
  const baseConf = isTrained ? 86 + Math.min(10, Math.floor(trainedModel.coveredHours / 3)) : 78;
  const sampleBonus = Math.min(4, (occupancyHistory?.length || 0) * 0.4);
  const confidence = Math.round(clamp(baseConf + sampleBonus - (anomaly.hasAnomaly ? 18 : 0), 55, 98));

  const approaching1 = !slot1Occupied && sensor1 <= threshold + 12 && sensor1 > threshold;
  const approaching2 = !slot2Occupied && sensor2 <= threshold + 12 && sensor2 > threshold;

  const modelSource = isTrained
    ? `${trainedModel.totalSamples.toLocaleString('tr-TR')} gerçek PostgreSQL kaydıyla eğitilmiş ML modeline göre`
    : 'Yapay zeka tahminine göre';

  let recommendation = '';
  let barrierAdvice = 'Normal Giriş';
  let etaText = 'Müsait';

  if (anomaly.hasAnomaly) {
    recommendation = `Sensör uyarısı: ${anomaly.message}. HC-SR04 bağlantılarını kontrol edin.`;
    barrierAdvice = 'Manuel Kontrol';
    etaText = 'Kontrol Gerekli';
  } else if (occupancy >= 100) {
    recommendation = `Otopark %100 dolu. Bariyer kapalı tutulmalı. ${modelSource} sonraki saat doluluk %${nextHourPrediction} bekleniyor.`;
    barrierAdvice = 'Girişi Kilitle';
    etaText = '~12 dk';
  } else if (approaching1 || approaching2) {
    const target = approaching1 ? 'Park Yeri 01' : 'Park Yeri 02';
    const dist = approaching1 ? sensor1 : sensor2;
    recommendation = `${target} bölgesine araç yaklaşıyor (${dist.toFixed(1)} cm). ${threshold} cm altında LED otomatik yanacak.`;
    barrierAdvice = 'Girişe Hazır';
    etaText = 'Araç Yaklaşıyor';
  } else if (occupancy === 50) {
    const freeSlot = !slot1Occupied ? 'Park Yeri 01' : 'Park Yeri 02';
    recommendation = `Otopark %50 dolu. Gelen araçlar ${freeSlot} alanına yönlendirilebilir. ${modelSource} en yoğun saat ${peakHourStr} (%${peakVal}).`;
    barrierAdvice = 'Bariyer Açılabilir';
    etaText = '1 Yer Müsait';
  } else {
    recommendation = `Tüm park yerleri boş ve LED'ler sönük. ${modelSource} sonraki saat %${nextHourPrediction}, en yoğun saatte (${peakHourStr}) %${peakVal} doluluk bekleniyor.`;
    barrierAdvice = 'Serbest Giriş';
    etaText = '2 Yer Müsait';
  }

  return {
    forecast,
    hourlyProfile: profile,
    isTrained,
    trainedSamples: trainedModel?.totalSamples || 0,
    nextHourPrediction,
    confidence,
    peakHourStr,
    peakVal,
    trendLabel: trend.label,
    barrierAdvice,
    etaText,
    anomaly,
    recommendation
  };
}
