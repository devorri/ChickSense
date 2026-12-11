export interface Device {
  device_id: string;
  name: string;
  location: string;
  temp_min: number;
  temp_max: number;
  humidity_min: number;
  humidity_max: number;
  status: 'online' | 'offline';
  last_seen_at: string | null;
  created_at: string;
}

export interface SensorReading {
  id: number;
  device_id: string;
  temperature: number;
  humidity: number;
  heat_index: number | null;
  recorded_at: string;
}

export interface AlertItem {
  id: number;
  device_id: string;
  reading_id: number | null;
  alert_type: 'temp_high' | 'temp_low' | 'humidity_high' | 'humidity_low';
  message: string;
  severity: 'warning' | 'critical';
  acknowledged: boolean;
  created_at: string;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: string;
  last_login_at: string | null;
  created_at: string;
}

export type MonitoringPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type ChartMetric = 'both' | 'temperature' | 'humidity';
export type AppView = 'landing' | 'login' | 'overview' | 'logs';

export interface ChartPoint {
  label: string;
  fullLabel: string;
  temperature: number;
  humidity: number;
  heatIndex: number | null;
  sampleCount: number;
}

export interface PeriodStats {
  avgTemp: number | null;
  minTemp: number | null;
  maxTemp: number | null;
  avgHum: number | null;
  minHum: number | null;
  maxHum: number | null;
  totalSamples: number;
  outOfRangeCount: number;
}
