import { useState } from 'react';
import type { ChartMetric, ChartPoint, Device } from '../types/chicksense';

interface TrendChartProps {
  points: ChartPoint[];
  metric: ChartMetric;
  device: Device;
  interactive?: boolean;
}

const WIDTH = 820;
const HEIGHT = 240;
const PAD = { top: 18, right: 20, bottom: 30, left: 44 };

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function TrendChart({
  points,
  metric,
  device,
  interactive = true,
}: TrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="cs-empty">
        No sensor readings in this period yet. Waiting for ESP32/DHT11 telemetry…
      </div>
    );
  }

  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;

  const temps = points.map((p) => p.temperature);
  const hums = points.map((p) => p.humidity);

  const tempMinVal = Math.floor(Math.min(...temps, device.temp_min) - 2);
  const tempMaxVal = Math.ceil(Math.max(...temps, device.temp_max) + 2);
  const humMinVal = Math.max(0, Math.floor(Math.min(...hums, device.humidity_min) - 5));
  const humMaxVal = Math.min(100, Math.ceil(Math.max(...hums, device.humidity_max) + 5));

  const xForIndex = (i: number) => {
    if (points.length === 1) return PAD.left + plotW / 2;
    return PAD.left + (i / (points.length - 1)) * plotW;
  };

  const yForTemp = (v: number) => {
    const ratio = (v - tempMinVal) / Math.max(1, tempMaxVal - tempMinVal);
    return PAD.top + plotH - ratio * plotH;
  };

  const yForHum = (v: number) => {
    const ratio = (v - humMinVal) / Math.max(1, humMaxVal - humMinVal);
    return PAD.top + plotH - ratio * plotH;
  };

  const tempCoords = points.map((p, i) => ({ x: xForIndex(i), y: yForTemp(p.temperature) }));
  const humCoords = points.map((p, i) => ({ x: xForIndex(i), y: yForHum(p.humidity) }));

  const tempPath = buildSmoothPath(tempCoords);
  const humPath = buildSmoothPath(humCoords);

  const baseLineY = PAD.top + plotH;
  const tempArea =
    tempCoords.length > 1
      ? `${tempPath} L ${tempCoords[tempCoords.length - 1].x.toFixed(1)} ${baseLineY} L ${tempCoords[0].x.toFixed(1)} ${baseLineY} Z`
      : '';
  const humArea =
    humCoords.length > 1
      ? `${humPath} L ${humCoords[humCoords.length - 1].x.toFixed(1)} ${baseLineY} L ${humCoords[0].x.toFixed(1)} ${baseLineY} Z`
      : '';

  const showTemp = metric === 'both' || metric === 'temperature';
  const showHum = metric === 'both' || metric === 'humidity';

  const yTicks = [0, 0.33, 0.66, 1].map((t) => {
    const y = PAD.top + plotH * (1 - t);
    const label =
      metric === 'humidity'
        ? `${Math.round(humMinVal + (humMaxVal - humMinVal) * t)}%`
        : `${(tempMinVal + (tempMaxVal - tempMinVal) * t).toFixed(0)}°`;
    return { y, label };
  });

  const tickCount = Math.min(7, points.length);
  const xTicks = Array.from({ length: tickCount }, (_, idx) => {
    const pIdx =
      tickCount === 1 ? 0 : Math.round((idx / (tickCount - 1)) * (points.length - 1));
    return {
      x: xForIndex(pIdx),
      label: points[pIdx].label,
    };
  });

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const clamped = Math.max(PAD.left, Math.min(WIDTH - PAD.right, relX));
    const ratio = (clamped - PAD.left) / plotW;
    const nearest = Math.round(ratio * (points.length - 1));
    setHoverIdx(Math.max(0, Math.min(points.length - 1, nearest)));
  };

  const activePoint = interactive && hoverIdx !== null ? points[hoverIdx] : null;
  const activeX = hoverIdx !== null ? xForIndex(hoverIdx) : 0;
  const tooltipLeftPct = hoverIdx !== null ? (activeX / WIDTH) * 100 : 50;

  return (
    <div className="cs-chart-shell">
      {activePoint && (
        <div
          className="cs-tooltip"
          style={{ left: `${Math.min(84, Math.max(16, tooltipLeftPct))}%` }}
        >
          <div className="cs-tooltip-time">
            {activePoint.fullLabel}
            {activePoint.sampleCount > 1 ? ` · avg (${activePoint.sampleCount})` : ''}
          </div>
          {showTemp && (
            <div className="cs-tooltip-row">
              <span style={{ color: '#ff8f85' }}>Temp</span>
              <strong>{activePoint.temperature.toFixed(1)}°C</strong>
            </div>
          )}
          {showHum && (
            <div className="cs-tooltip-row">
              <span style={{ color: '#7cc4f8' }}>Humidity</span>
              <strong>{activePoint.humidity.toFixed(1)}%</strong>
            </div>
          )}
          {activePoint.heatIndex !== null && (
            <div className="cs-tooltip-row">
              <span style={{ color: '#d4d4d4' }}>Heat Idx</span>
              <strong>{activePoint.heatIndex.toFixed(1)}°C</strong>
            </div>
          )}
        </div>
      )}

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="cs-chart-svg"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="ChickSense environment trend chart"
      >
        <defs>
          <linearGradient id="csTempFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d93829" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#d93829" stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id="csHumFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2389d4" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#2389d4" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {metric === 'temperature' && (
          <rect
            x={PAD.left}
            y={yForTemp(device.temp_max)}
            width={plotW}
            height={Math.max(0, yForTemp(device.temp_min) - yForTemp(device.temp_max))}
            fill="#1b4d1e"
            opacity="0.07"
            rx="4"
          />
        )}
        {metric === 'humidity' && (
          <rect
            x={PAD.left}
            y={yForHum(device.humidity_max)}
            width={plotW}
            height={Math.max(0, yForHum(device.humidity_min) - yForHum(device.humidity_max))}
            fill="#1b4d1e"
            opacity="0.07"
            rx="4"
          />
        )}

        {yTicks.map((tick, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={tick.y}
              y2={tick.y}
              stroke="#e5e5e5"
              strokeDasharray={i === 0 ? undefined : '3 4'}
            />
            <text
              x={PAD.left - 10}
              y={tick.y + 4}
              textAnchor="end"
              fill="#737373"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {xTicks.map((tick, i) => (
          <text
            key={i}
            x={tick.x}
            y={HEIGHT - 6}
            textAnchor="middle"
            fill="#737373"
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
          >
            {tick.label}
          </text>
        ))}

        {showHum && humArea && <path d={humArea} fill="url(#csHumFill)" />}
        {showHum && (
          <path
            d={humPath}
            fill="none"
            stroke="#2389d4"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        )}

        {showTemp && tempArea && <path d={tempArea} fill="url(#csTempFill)" />}
        {showTemp && (
          <path
            d={tempPath}
            fill="none"
            stroke="#d93829"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        )}

        {interactive && hoverIdx !== null && (
          <g>
            <line
              x1={activeX}
              x2={activeX}
              y1={PAD.top}
              y2={baseLineY}
              stroke="#0a0a0a"
              strokeOpacity="0.28"
              strokeDasharray="3 3"
            />
            {showHum && (
              <circle
                cx={humCoords[hoverIdx].x}
                cy={humCoords[hoverIdx].y}
                r="4.5"
                fill="#2389d4"
                stroke="#ffffff"
                strokeWidth="2"
              />
            )}
            {showTemp && (
              <circle
                cx={tempCoords[hoverIdx].x}
                cy={tempCoords[hoverIdx].y}
                r="4.5"
                fill="#d93829"
                stroke="#ffffff"
                strokeWidth="2"
              />
            )}
          </g>
        )}
      </svg>

      <div className="cs-chart-legend">
        {showTemp && (
          <span className="cs-legend-item">
            <span className="cs-legend-swatch" style={{ background: '#d93829' }} />
            Temperature (°C)
          </span>
        )}
        {showHum && (
          <span className="cs-legend-item">
            <span className="cs-legend-swatch" style={{ background: '#2389d4' }} />
            Humidity (%)
          </span>
        )}
        {metric !== 'both' && (
          <span className="cs-legend-item">
            <span
              className="cs-legend-swatch"
              style={{ background: 'rgba(27, 77, 30, 0.25)', height: 8 }}
            />
            Target Safe Zone
          </span>
        )}
      </div>
    </div>
  );
}
