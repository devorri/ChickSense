import { getPeriodLabel, isReadingNormal } from '../lib/demoData';
import { TrendChart } from './TrendChart';
import type {
  ChartPoint,
  Device,
  MonitoringPeriod,
  PeriodStats,
  SensorReading,
} from '../types/chicksense';

interface PrintReportProps {
  device: Device | null;
  period: MonitoringPeriod;
  stats: PeriodStats;
  chartPoints: ChartPoint[];
  readings: SensorReading[];
  generatedAtMs: number;
}

export function PrintReport({
  device,
  period,
  stats,
  chartPoints,
  readings,
  generatedAtMs,
}: PrintReportProps) {
  const generated = new Date(generatedAtMs);
  const printRows = [...readings].reverse().slice(0, 120);

  return (
    <section className="cs-print-sheet" aria-hidden="true">
      <header className="cs-print-header">
        <div className="cs-print-brand">
          <img src="/logo.png" alt="ChickSense logo" />
          <div>
            <h1 className="cs-print-title">ChickSense Farm Monitoring Report</h1>
            <p className="cs-print-sub">
              {device?.name ?? 'Brooder Unit'} · {device?.location ?? 'Coop'} ({device?.device_id ?? '—'})
            </p>
          </div>
        </div>

        <div className="cs-print-meta">
          <div>
            <strong>Period:</strong> {getPeriodLabel(period)}
          </div>
          <div>
            <strong>Generated:</strong>{' '}
            {generated.toLocaleDateString([], {
              year: 'numeric',
              month: 'short',
              day: '2-digit',
            })}{' '}
            {generated.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
          {device && (
            <div>
              <strong>Targets:</strong> {device.temp_min}–{device.temp_max}°C ·{' '}
              {device.humidity_min}–{device.humidity_max}% RH
            </div>
          )}
        </div>
      </header>

      <div className="cs-print-kpis">
        <div className="cs-print-kpi">
          <div className="cs-print-kpi-label">Avg Temperature</div>
          <div className="cs-print-kpi-val">
            {stats.avgTemp != null ? `${stats.avgTemp.toFixed(1)}°C` : '—'}
          </div>
          <div className="cs-print-kpi-sub">
            Min {stats.minTemp?.toFixed(1) ?? '—'}° · Max {stats.maxTemp?.toFixed(1) ?? '—'}°
          </div>
        </div>

        <div className="cs-print-kpi">
          <div className="cs-print-kpi-label">Avg Humidity</div>
          <div className="cs-print-kpi-val">
            {stats.avgHum != null ? `${stats.avgHum.toFixed(1)}%` : '—'}
          </div>
          <div className="cs-print-kpi-sub">
            Min {stats.minHum?.toFixed(0) ?? '—'}% · Max {stats.maxHum?.toFixed(0) ?? '—'}%
          </div>
        </div>

        <div className="cs-print-kpi">
          <div className="cs-print-kpi-label">Total Readings</div>
          <div className="cs-print-kpi-val">{stats.totalSamples}</div>
          <div className="cs-print-kpi-sub">DHT11 telemetry samples</div>
        </div>

        <div className="cs-print-kpi">
          <div className="cs-print-kpi-label">Out-of-Range Logs</div>
          <div className="cs-print-kpi-val">{stats.outOfRangeCount}</div>
          <div className="cs-print-kpi-sub">Threshold excursions</div>
        </div>
      </div>

      {device && chartPoints.length > 0 && (
        <>
          <div className="cs-print-section-title">Climate Trend ({getPeriodLabel(period)})</div>
          <div className="cs-print-chart-box">
            <TrendChart
              points={chartPoints}
              metric="both"
              device={device}
              interactive={false}
            />
          </div>
        </>
      )}

      <div className="cs-print-section-title">
        Recorded Sensor Logs (Showing {printRows.length} of {readings.length} entries)
      </div>
      <table className="cs-print-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Time</th>
            <th>Temperature</th>
            <th>Humidity</th>
            <th>Heat Index</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {printRows.map((row) => {
            const d = new Date(row.recorded_at);
            const normal = isReadingNormal(row, device);
            return (
              <tr key={row.id}>
                <td>
                  {d.toLocaleDateString([], {
                    year: 'numeric',
                    month: 'short',
                    day: '2-digit',
                  })}
                </td>
                <td>
                  {d.toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </td>
                <td>{row.temperature.toFixed(1)}°C</td>
                <td>{row.humidity.toFixed(1)}%</td>
                <td>{row.heat_index != null ? `${row.heat_index.toFixed(1)}°C` : '—'}</td>
                <td>{normal ? 'Normal' : 'Alert'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <footer className="cs-print-footer">
        <span>ChickSense Poultry Farm Monitoring System</span>
        <span>Reviewed by: __________________________</span>
      </footer>
    </section>
  );
}
