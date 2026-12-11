import { useState } from 'react';
import { X } from 'lucide-react';
import type { Device } from '../types/chicksense';

interface ThresholdModalProps {
  device: Device;
  onClose: () => void;
  onSave: (updates: {
    temp_min: number;
    temp_max: number;
    humidity_min: number;
    humidity_max: number;
  }) => Promise<void>;
}

const PRESETS = [
  { label: 'Week 1 Chicks', temp_min: 32, temp_max: 35, humidity_min: 55, humidity_max: 70 },
  { label: 'Week 2 Chicks', temp_min: 29, temp_max: 32, humidity_min: 50, humidity_max: 68 },
  { label: 'Week 3 Chicks', temp_min: 26, temp_max: 29, humidity_min: 50, humidity_max: 65 },
  { label: 'Adult Coop', temp_min: 18, temp_max: 26, humidity_min: 45, humidity_max: 65 },
];

export function ThresholdModal({ device, onClose, onSave }: ThresholdModalProps) {
  const [tempMin, setTempMin] = useState(device.temp_min);
  const [tempMax, setTempMax] = useState(device.temp_max);
  const [humMin, setHumMin] = useState(device.humidity_min);
  const [humMax, setHumMax] = useState(device.humidity_max);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tempMin >= tempMax || humMin >= humMax) return;
    setSaving(true);
    try {
      await onSave({
        temp_min: Number(tempMin),
        temp_max: Number(tempMax),
        humidity_min: Number(humMin),
        humidity_max: Number(humMax),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cs-modal-backdrop" onClick={onClose}>
      <div className="cs-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cs-modal-head">
          <div>
            <h3 className="cs-card-title">Safe Climate Thresholds</h3>
            <p className="cs-card-sub">
              {device.name} · Alerts trigger automatically outside these bounds.
            </p>
          </div>
          <button
            type="button"
            className="cs-btn cs-btn--icon cs-btn--ghost"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="cs-presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="cs-preset-btn"
              onClick={() => {
                setTempMin(p.temp_min);
                setTempMax(p.temp_max);
                setHumMin(p.humidity_min);
                setHumMax(p.humidity_max);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cs-form-grid">
            <div className="cs-field">
              <label htmlFor="tempMin">Min Temp (°C)</label>
              <input
                id="tempMin"
                type="number"
                step="0.5"
                value={tempMin}
                onChange={(e) => setTempMin(Number(e.target.value))}
                required
              />
            </div>
            <div className="cs-field">
              <label htmlFor="tempMax">Max Temp (°C)</label>
              <input
                id="tempMax"
                type="number"
                step="0.5"
                value={tempMax}
                onChange={(e) => setTempMax(Number(e.target.value))}
                required
              />
            </div>
            <div className="cs-field">
              <label htmlFor="humMin">Min Humidity (%)</label>
              <input
                id="humMin"
                type="number"
                step="1"
                min="0"
                max="100"
                value={humMin}
                onChange={(e) => setHumMin(Number(e.target.value))}
                required
              />
            </div>
            <div className="cs-field">
              <label htmlFor="humMax">Max Humidity (%)</label>
              <input
                id="humMax"
                type="number"
                step="1"
                min="0"
                max="100"
                value={humMax}
                onChange={(e) => setHumMax(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="cs-modal-actions">
            <button type="button" className="cs-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="cs-btn cs-btn--black" disabled={saving}>
              {saving ? 'Saving…' : 'Save Thresholds'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
