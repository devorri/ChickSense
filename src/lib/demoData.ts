import type {
  AlertItem,
  ChartPoint,
  Device,
  MonitoringPeriod,
  PeriodStats,
  SensorReading,
} from '../types/chicksense';

export function createDemoDevices(): Device[] {
  const now = new Date().toISOString();
  return [
    {
      device_id: 'chicksense-01',
      name: 'Brooder House 1',
      location: 'Coop A · North Wing',
      temp_min: 30.0,
      temp_max: 35.0,
      humidity_min: 50.0,
      humidity_max: 70.0,
      status: 'online',
      last_seen_at: now,
      created_at: new Date(Date.now() - 86400000 * 365).toISOString(),
    },
    {
      device_id: 'chicksense-02',
      name: 'Grow-Out Pen 2',
      location: 'Coop B · East Wing',
      temp_min: 24.0,
      temp_max: 30.0,
      humidity_min: 50.0,
      humidity_max: 68.0,
      status: 'online',
      last_seen_at: new Date(Date.now() - 20000).toISOString(),
      created_at: new Date(Date.now() - 86400000 * 300).toISOString(),
    },
  ];
}

/**
 * Generates realistic multi-span readings covering today (every 30m),
 * the last 7 days (every 6h), the last 30 days (daily), and the last 12 months (every 4 days)
 * so Daily, Weekly, Monthly, Yearly charts, logs, pagination, and print reports work immediately.
 */
export function createDemoReadings(deviceId: string): SensorReading[] {
  const isBrooder = deviceId === 'chicksense-01';
  const baseTemp = isBrooder ? 32.4 : 27.0;
  const baseHum = isBrooder ? 59.0 : 61.5;

  const now = Date.now();
  const timestamps: number[] = [];

  // 1. Yearly span (365 days ago -> 31 days ago, every 4 days)
  for (let d = 364; d >= 31; d -= 4) {
    timestamps.push(now - d * 24 * 60 * 60 * 1000);
  }
  // 2. Monthly span (30 days ago -> 8 days ago, twice daily)
  for (let d = 30; d >= 8; d--) {
    timestamps.push(now - d * 24 * 60 * 60 * 1000 - 6 * 3600 * 1000);
    timestamps.push(now - d * 24 * 60 * 60 * 1000);
  }
  // 3. Weekly span (7 days ago -> 1 day ago, every 6 hours)
  for (let h = 168; h >= 25; h -= 6) {
    timestamps.push(now - h * 60 * 60 * 1000);
  }
  // 4. Daily span (last 24 hours, every 30 minutes)
  for (let m = 24 * 60; m >= 0; m -= 30) {
    timestamps.push(now - m * 60 * 1000);
  }

  return timestamps.map((ts, idx) => {
    const dayOfYear = Math.floor(ts / (24 * 60 * 60 * 1000));
    const seasonalWave = Math.sin(dayOfYear * 0.017) * 1.4;
    const diurnalWave = Math.sin(idx * 0.42) * 1.2 + Math.cos(idx * 0.19) * 0.6;
    // Occasional realistic excursion for alert demonstration
    const spike = idx % 29 === 11 ? 2.4 : idx % 37 === 5 ? -2.3 : 0;

    const temperature = Number((baseTemp + seasonalWave * 0.5 + diurnalWave + spike).toFixed(1));
    const humidity = Number(
      Math.max(
        38,
        Math.min(82, baseHum - seasonalWave * 1.8 + Math.cos(idx * 0.35) * 5.2 + (spike < 0 ? 7 : 0))
      ).toFixed(1)
    );
    const heatIndex = Number((temperature + (humidity - 50) * 0.07).toFixed(1));

    return {
      id: 10000 + idx,
      device_id: deviceId,
      temperature,
      humidity,
      heat_index: heatIndex,
      recorded_at: new Date(ts).toISOString(),
    };
  });
}

export function createDemoAlerts(deviceId: string): AlertItem[] {
  const now = Date.now();
  if (deviceId === 'chicksense-01') {
    return [
      {
        id: 1,
        device_id: deviceId,
        reading_id: 10180,
        alert_type: 'temp_high',
        message: 'High temperature: 35.6°C (max 35.0°C)',
        severity: 'warning',
        acknowledged: false,
        created_at: new Date(now - 38 * 60 * 1000).toISOString(),
      },
      {
        id: 2,
        device_id: deviceId,
        reading_id: 10162,
        alert_type: 'humidity_low',
        message: 'Low humidity: 47.5% (min 50.0%)',
        severity: 'warning',
        acknowledged: true,
        created_at: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 3,
        device_id: deviceId,
        reading_id: 10110,
        alert_type: 'temp_low',
        message: 'Low temperature: 29.2°C (min 30.0°C)',
        severity: 'critical',
        acknowledged: true,
        created_at: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
      },
    ];
  }

  return [
    {
      id: 4,
      device_id: deviceId,
      reading_id: 10175,
      alert_type: 'humidity_high',
      message: 'High humidity: 70.4% (max 68.0%)',
      severity: 'warning',
      acknowledged: false,
      created_at: new Date(now - 75 * 60 * 1000).toISOString(),
    },
  ];
}

export function getPeriodCutoffMs(period: MonitoringPeriod, nowMs: number): number {
  const day = 24 * 60 * 60 * 1000;
  switch (period) {
    case 'daily':
      return nowMs - day;
    case 'weekly':
      return nowMs - 7 * day;
    case 'monthly':
      return nowMs - 30 * day;
    case 'yearly':
      return nowMs - 365 * day;
  }
}

export function getPeriodLabel(period: MonitoringPeriod): string {
  switch (period) {
    case 'daily':
      return 'Daily (Last 24 Hours)';
    case 'weekly':
      return 'Weekly (Last 7 Days)';
    case 'monthly':
      return 'Monthly (Last 30 Days)';
    case 'yearly':
      return 'Yearly (Last 12 Months)';
  }
}

export function isReadingNormal(reading: SensorReading, device: Device | null): boolean {
  if (!device) return true;
  return (
    reading.temperature >= device.temp_min &&
    reading.temperature <= device.temp_max &&
    reading.humidity >= device.humidity_min &&
    reading.humidity <= device.humidity_max
  );
}

export function computePeriodStats(
  readings: SensorReading[],
  device: Device | null
): PeriodStats {
  if (readings.length === 0) {
    return {
      avgTemp: null,
      minTemp: null,
      maxTemp: null,
      avgHum: null,
      minHum: null,
      maxHum: null,
      totalSamples: 0,
      outOfRangeCount: 0,
    };
  }

  let sumT = 0;
  let sumH = 0;
  let minT = Infinity;
  let maxT = -Infinity;
  let minH = Infinity;
  let maxH = -Infinity;
  let outOfRange = 0;

  for (const r of readings) {
    sumT += r.temperature;
    sumH += r.humidity;
    if (r.temperature < minT) minT = r.temperature;
    if (r.temperature > maxT) maxT = r.temperature;
    if (r.humidity < minH) minH = r.humidity;
    if (r.humidity > maxH) maxH = r.humidity;
    if (!isReadingNormal(r, device)) outOfRange++;
  }

  return {
    avgTemp: Number((sumT / readings.length).toFixed(1)),
    minTemp: Number(minT.toFixed(1)),
    maxTemp: Number(maxT.toFixed(1)),
    avgHum: Number((sumH / readings.length).toFixed(1)),
    minHum: Number(minH.toFixed(1)),
    maxHum: Number(maxH.toFixed(1)),
    totalSamples: readings.length,
    outOfRangeCount: outOfRange,
  };
}

/**
 * Aggregates readings into clean buckets matching Daily, Weekly, Monthly, and Yearly monitoring views.
 */
export function buildChartSeries(
  readings: SensorReading[],
  period: MonitoringPeriod
): ChartPoint[] {
  if (readings.length === 0) return [];

  if (period === 'daily') {
    // Keep up to 48 granular points across the last 24h
    const step = Math.max(1, Math.floor(readings.length / 48));
    return readings
      .filter((_, idx) => idx % step === 0 || idx === readings.length - 1)
      .map((r) => {
        const d = new Date(r.recorded_at);
        return {
          label: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          fullLabel: d.toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
          temperature: r.temperature,
          humidity: r.humidity,
          heatIndex: r.heat_index,
          sampleCount: 1,
        };
      });
  }

  const buckets = new Map<
    string,
    {
      label: string;
      fullLabel: string;
      tempSum: number;
      humSum: number;
      hiSum: number;
      hiCount: number;
      count: number;
    }
  >();

  for (const r of readings) {
    const d = new Date(r.recorded_at);
    let key: string;
    let label: string;
    let fullLabel: string;

    if (period === 'weekly') {
      key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      label = d.toLocaleDateString([], { weekday: 'short', day: 'numeric' });
      fullLabel = d.toLocaleDateString([], {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } else if (period === 'monthly') {
      key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      label = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      fullLabel = d.toLocaleDateString([], {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } else {
      // yearly -> group by month
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      label = d.toLocaleDateString([], { month: 'short', year: '2-digit' });
      fullLabel = d.toLocaleDateString([], { month: 'long', year: 'numeric' });
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.tempSum += r.temperature;
      existing.humSum += r.humidity;
      if (r.heat_index !== null) {
        existing.hiSum += r.heat_index;
        existing.hiCount += 1;
      }
      existing.count += 1;
    } else {
      buckets.set(key, {
        label,
        fullLabel,
        tempSum: r.temperature,
        humSum: r.humidity,
        hiSum: r.heat_index ?? 0,
        hiCount: r.heat_index !== null ? 1 : 0,
        count: 1,
      });
    }
  }

  return Array.from(buckets.values()).map((b) => ({
    label: b.label,
    fullLabel: b.fullLabel,
    temperature: Number((b.tempSum / b.count).toFixed(1)),
    humidity: Number((b.humSum / b.count).toFixed(1)),
    heatIndex: b.hiCount > 0 ? Number((b.hiSum / b.hiCount).toFixed(1)) : null,
    sampleCount: b.count,
  }));
}
