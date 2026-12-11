import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
} from 'lucide-react';
import { getPeriodLabel, isReadingNormal } from '../lib/demoData';
import type { Device, MonitoringPeriod, SensorReading } from '../types/chicksense';

interface LogsPanelProps {
  readings: SensorReading[];
  device: Device | null;
  period: MonitoringPeriod;
  onPeriodChange: (period: MonitoringPeriod) => void;
  onPrint: () => void;
  onExportCsv: (rows: SensorReading[]) => void;
  title?: string;
  defaultPageSize?: number;
  compact?: boolean;
}

function formatLogDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

function formatLogTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function LogsPanel({
  readings,
  device,
  period,
  onPeriodChange,
  onPrint,
  onExportCsv,
  title = 'Temperature & Humidity Logs',
  defaultPageSize = 10,
  compact = false,
}: LogsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'normal' | 'alert'>('all');
  const [dateSearch, setDateSearch] = useState('');
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const query = dateSearch.trim().toLowerCase();
    return [...readings]
      .reverse()
      .filter((row) => {
        const normal = isReadingNormal(row, device);
        if (statusFilter === 'normal' && !normal) return false;
        if (statusFilter === 'alert' && normal) return false;
        if (query) {
          const dateStr = `${formatLogDate(row.recorded_at)} ${formatLogTime(row.recorded_at)}`.toLowerCase();
          if (!dateStr.includes(query)) return false;
        }
        return true;
      });
  }, [readings, device, statusFilter, dateSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(startIdx, startIdx + pageSize);
  const pageNumbers = getPageNumbers(safePage, totalPages);

  return (
    <article className="cs-card">
      <div className="cs-card-head">
        <div>
          <h2 className="cs-card-title">{title}</h2>
          <p className="cs-card-sub">
            {getPeriodLabel(period)} · {filtered.length} recorded entr
            {filtered.length === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cs-btn"
            onClick={() => onExportCsv(filtered)}
            disabled={filtered.length === 0}
          >
            <Download size={14} />
            CSV
          </button>
          <button
            type="button"
            className="cs-btn cs-btn--black"
            onClick={onPrint}
            disabled={filtered.length === 0}
          >
            <Printer size={14} />
            Print Report
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="cs-filters-bar">
        <div className="cs-filters-left">
          {!compact && (
            <div className="cs-segmented" role="group" aria-label="Log period">
              {(
                [
                  ['daily', 'Daily'],
                  ['weekly', 'Weekly'],
                  ['monthly', 'Monthly'],
                  ['yearly', 'Yearly'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={period === key ? 'is-active' : undefined}
                  onClick={() => {
                    onPeriodChange(key);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="cs-segmented" role="group" aria-label="Status filter">
            {(
              [
                ['all', 'All'],
                ['normal', 'Normal'],
                ['alert', 'Alert'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={statusFilter === key ? 'is-active' : undefined}
                onClick={() => {
                  setStatusFilter(key);
                  setPage(1);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {!compact && (
            <input
              type="text"
              className="cs-input"
              placeholder="Filter date or time (e.g. Dec 11)"
              value={dateSearch}
              onChange={(e) => {
                setDateSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Filter logs by date or time"
            />
          )}
        </div>

        <div className="cs-select-wrap">
          <select
            className="cs-select"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            aria-label="Rows per page"
          >
            <option value={8}>8 / page</option>
            <option value={10}>10 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
          <ChevronDown size={14} className="cs-select-chevron" />
        </div>
      </div>

      {/* Table */}
      {pageRows.length === 0 ? (
        <div className="cs-empty">No sensor logs match the selected filters.</div>
      ) : (
        <div className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Temp (°C)</th>
                <th>Humidity (%)</th>
                <th>Heat Index</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const normal = isReadingNormal(row, device);
                const tempOut =
                  device &&
                  (row.temperature > device.temp_max || row.temperature < device.temp_min);

                return (
                  <tr key={row.id}>
                    <td>{formatLogDate(row.recorded_at)}</td>
                    <td>{formatLogTime(row.recorded_at)}</td>
                    <td style={{ color: tempOut ? 'var(--temp)' : undefined, fontWeight: tempOut ? 700 : 500 }}>
                      {row.temperature.toFixed(1)}°C
                    </td>
                    <td>{row.humidity.toFixed(1)}%</td>
                    <td>{row.heat_index != null ? `${row.heat_index.toFixed(1)}°C` : '—'}</td>
                    <td>
                      <span
                        className={`cs-status-tag ${
                          normal
                            ? 'cs-status-tag--ok'
                            : tempOut
                              ? 'cs-status-tag--danger'
                              : 'cs-status-tag--warn'
                        }`}
                      >
                        {normal ? 'Normal' : tempOut ? 'Temp Alert' : 'Humidity Alert'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      {filtered.length > 0 && (
        <div className="cs-pagination">
          <div className="cs-pagination-info">
            Showing {startIdx + 1}–{Math.min(startIdx + pageSize, filtered.length)} of{' '}
            {filtered.length} logs · Page {safePage} of {totalPages}
          </div>

          <div className="cs-pagination-controls">
            <button
              type="button"
              className="cs-page-btn"
              onClick={() => setPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
              disabled={safePage <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>

            {pageNumbers.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} className="cs-page-ellipsis">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`cs-page-btn ${item === safePage ? 'is-active' : ''}`}
                  onClick={() => setPage(item)}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              className="cs-page-btn"
              onClick={() => setPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))}
              disabled={safePage >= totalPages}
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
