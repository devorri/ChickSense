import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardList,
  Droplets,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  Printer,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Thermometer,
  Wifi,
} from 'lucide-react';
import {
  clearAdminSession,
  getStoredAdminSession,
  saveAdminSession,
} from './lib/auth';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  buildChartSeries,
  computePeriodStats,
  createDemoAlerts,
  createDemoDevices,
  createDemoReadings,
  getPeriodCutoffMs,
  getPeriodLabel,
} from './lib/demoData';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { LogsPanel } from './components/LogsPanel';
import { PrintReport } from './components/PrintReport';
import { ThresholdModal } from './components/ThresholdModal';
import { TrendChart } from './components/TrendChart';
import type {
  AdminUser,
  AlertItem,
  AppView,
  ChartMetric,
  Device,
  MonitoringPeriod,
  SensorReading,
} from './types/chicksense';

function getInitialView(): AppView {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/login')) return 'login';
  if (path.startsWith('/admin/logs')) return 'logs';
  if (path.startsWith('/admin')) return 'overview';
  return 'landing';
}

function viewToPath(view: AppView): string {
  if (view === 'login') return '/login';
  if (view === 'overview') return '/admin';
  if (view === 'logs') return '/admin/logs';
  return '/';
}

function isProtectedView(view: AppView): boolean {
  return view === 'overview' || view === 'logs';
}

function timeAgo(iso: string | null, nowMs: number): string {
  if (!iso) return 'Never';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function clampPct(value: number, min: number, max: number): number {
  if (max <= min) return 50;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

const PERIOD_OPTIONS: Array<{ key: MonitoringPeriod; label: string }> = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

function App() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(() =>
    getStoredAdminSession()
  );
  const [postLoginView, setPostLoginView] = useState<'overview' | 'logs'>(() => {
    const initial = getInitialView();
    return initial === 'logs' ? 'logs' : 'overview';
  });
  const [view, setView] = useState<AppView>(() => {
    const initial = getInitialView();
    const hasSession = Boolean(getStoredAdminSession());
    if (isProtectedView(initial) && !hasSession) return 'login';
    if (initial === 'login' && hasSession) return 'overview';
    return initial;
  });
  const [devices, setDevices] = useState<Device[]>(() =>
    isSupabaseConfigured ? [] : createDemoDevices()
  );
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('chicksense-01');
  const [readings, setReadings] = useState<SensorReading[]>(() =>
    isSupabaseConfigured ? [] : createDemoReadings('chicksense-01')
  );
  const [alerts, setAlerts] = useState<AlertItem[]>(() =>
    isSupabaseConfigured ? [] : createDemoAlerts('chicksense-01')
  );

  const [period, setPeriod] = useState<MonitoringPeriod>('daily');
  const [metric, setMetric] = useState<ChartMetric>('both');
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [dbError, setDbError] = useState<string | null>(null);
  const [showThresholdModal, setShowThresholdModal] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Live 1-second Date & Time clock
  useEffect(() => {
    const clock = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clock);
  }, []);

  // Keep URL aligned if an unauthenticated direct load was redirected to /login
  useEffect(() => {
    const expectedPath = viewToPath(view);
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState({}, '', expectedPath);
    }
  }, [view]);

  // Sync browser Back/Forward buttons (enforcing auth guard)
  useEffect(() => {
    const onPopState = () => {
      const target = getInitialView();
      if (isProtectedView(target) && !adminUser) {
        setPostLoginView(target === 'logs' ? 'logs' : 'overview');
        setView('login');
        return;
      }
      if (target === 'login' && adminUser) {
        setView('overview');
        return;
      }
      setView(target);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [adminUser]);

  const navigate = useCallback(
    (nextView: AppView) => {
      let resolvedView = nextView;
      if (isProtectedView(nextView) && !adminUser) {
        setPostLoginView(nextView === 'logs' ? 'logs' : 'overview');
        resolvedView = 'login';
      } else if (nextView === 'login' && adminUser) {
        resolvedView = 'overview';
      }

      setView(resolvedView);
      const targetPath = viewToPath(resolvedView);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [adminUser]
  );

  const handleLoginSuccess = useCallback(
    (user: AdminUser, rememberMe: boolean) => {
      saveAdminSession(user, rememberMe);
      setAdminUser(user);
      setView(postLoginView);
      const targetPath = viewToPath(postLoginView);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [postLoginView]
  );

  const handleLogout = useCallback(() => {
    clearAdminSession();
    setAdminUser(null);
    setShowThresholdModal(false);
    setPostLoginView('overview');
    setView('login');
    if (window.location.pathname !== '/login') {
      window.history.pushState({}, '', '/login');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const activeDevice = useMemo<Device | null>(() => {
    return devices.find((d) => d.device_id === selectedDeviceId) ?? devices[0] ?? null;
  }, [devices, selectedDeviceId]);

  const loadFromSupabase = useCallback(
    async (deviceId: string, activePeriod: MonitoringPeriod) => {
      if (!supabase) return null;

      const { data: devRows, error: devErr } = await supabase
        .from('devices')
        .select('*')
        .order('created_at', { ascending: true });

      if (devErr) {
        return {
          deviceList: [] as Device[],
          targetId: deviceId,
          readingList: [] as SensorReading[],
          alertList: [] as AlertItem[],
          errorMessage: devErr.message,
        };
      }

      const deviceList = (devRows ?? []) as Device[];
      const targetId =
        deviceList.find((d) => d.device_id === deviceId)?.device_id ??
        deviceList[0]?.device_id ??
        deviceId;

      const sinceIso = new Date(getPeriodCutoffMs(activePeriod, Date.now())).toISOString();

      const [{ data: readingRows, error: readErr }, { data: alertRows, error: alertErr }] =
        await Promise.all([
          supabase
            .from('sensor_readings')
            .select('*')
            .eq('device_id', targetId)
            .gte('recorded_at', sinceIso)
            .order('recorded_at', { ascending: true })
            .limit(2000),
          supabase
            .from('alerts')
            .select('*')
            .eq('device_id', targetId)
            .order('created_at', { ascending: false })
            .limit(25),
        ]);

      return {
        deviceList,
        targetId,
        readingList: (readingRows ?? []) as SensorReading[],
        alertList: (alertRows ?? []) as AlertItem[],
        errorMessage: readErr?.message ?? alertErr?.message ?? null,
      };
    },
    []
  );

  const handleManualRefresh = useCallback(async () => {
    setNowMs(Date.now());
    if (!supabase) {
      setReadings(createDemoReadings(selectedDeviceId));
      setAlerts(createDemoAlerts(selectedDeviceId));
      return;
    }

    setLoading(true);
    try {
      const result = await loadFromSupabase(selectedDeviceId, period);
      if (result) {
        setDbError(result.errorMessage);
        setDevices(result.deviceList);
        if (result.targetId !== selectedDeviceId) {
          setSelectedDeviceId(result.targetId);
        }
        setReadings(result.readingList);
        setAlerts(result.alertList);
      }
    } finally {
      setLoading(false);
    }
  }, [loadFromSupabase, selectedDeviceId, period]);

  const handleSelectDevice = (nextDeviceId: string) => {
    setSelectedDeviceId(nextDeviceId);
    setNowMs(Date.now());
    if (!supabase) {
      setReadings(createDemoReadings(nextDeviceId));
      setAlerts(createDemoAlerts(nextDeviceId));
    } else {
      setLoading(true);
    }
  };

  const handlePeriodChange = (nextPeriod: MonitoringPeriod) => {
    setPeriod(nextPeriod);
    if (supabase) {
      setLoading(true);
    }
  };

  // Load Supabase data on mount, device switch, or period change
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    void loadFromSupabase(selectedDeviceId, period)
      .then((result) => {
        if (cancelled || !result) return;
        setDbError(result.errorMessage);
        setDevices(result.deviceList);
        if (result.targetId !== selectedDeviceId) {
          setSelectedDeviceId(result.targetId);
        }
        setReadings(result.readingList);
        setAlerts(result.alertList);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadFromSupabase, selectedDeviceId, period]);

  // Realtime subscriptions (Supabase) or gentle 10s live heartbeat (Demo)
  useEffect(() => {
    if (supabase) {
      const client = supabase;
      const channel = client
        .channel(`chicksense-${selectedDeviceId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'sensor_readings',
            filter: `device_id=eq.${selectedDeviceId}`,
          },
          (payload) => {
            const next = payload.new as SensorReading;
            setReadings((prev) => [...prev, next]);
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'devices',
            filter: `device_id=eq.${selectedDeviceId}`,
          },
          (payload) => {
            const updated = payload.new as Device;
            setDevices((prev) =>
              prev.map((d) => (d.device_id === updated.device_id ? updated : d))
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'alerts',
            filter: `device_id=eq.${selectedDeviceId}`,
          },
          () => {
            void loadFromSupabase(selectedDeviceId, period).then((result) => {
              if (result) setAlerts(result.alertList);
            });
          }
        )
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    }

    const timer = window.setInterval(() => {
      const tickIso = new Date().toISOString();
      setReadings((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        const nextTemp = Number(
          (last.temperature + (Math.random() - 0.48) * 0.2).toFixed(1)
        );
        const nextHum = Number(
          Math.max(35, Math.min(85, last.humidity + (Math.random() - 0.5) * 0.8)).toFixed(1)
        );
        const nextReading: SensorReading = {
          id: last.id + 1,
          device_id: selectedDeviceId,
          temperature: nextTemp,
          humidity: nextHum,
          heat_index: Number((nextTemp + (nextHum - 50) * 0.07).toFixed(1)),
          recorded_at: tickIso,
        };
        return [...prev, nextReading];
      });
      setDevices((prev) =>
        prev.map((d) =>
          d.device_id === selectedDeviceId
            ? { ...d, last_seen_at: tickIso, status: 'online' }
            : d
        )
      );
    }, 10000);

    return () => window.clearInterval(timer);
  }, [selectedDeviceId, period, loadFromSupabase]);

  // Period-filtered readings (Daily / Weekly / Monthly / Yearly)
  const periodReadings = useMemo(() => {
    const cutoff = getPeriodCutoffMs(period, nowMs);
    return readings.filter((r) => new Date(r.recorded_at).getTime() >= cutoff);
  }, [readings, period, nowMs]);

  const chartPoints = useMemo(
    () => buildChartSeries(periodReadings, period),
    [periodReadings, period]
  );

  const periodStats = useMemo(
    () => computePeriodStats(periodReadings, activeDevice),
    [periodReadings, activeDevice]
  );

  const latest = readings[readings.length - 1] ?? null;
  const previous = readings[readings.length - 2] ?? null;

  const tempDelta =
    latest && previous ? Number((latest.temperature - previous.temperature).toFixed(1)) : null;
  const humDelta =
    latest && previous ? Number((latest.humidity - previous.humidity).toFixed(1)) : null;

  const tempState = useMemo(() => {
    if (!latest || !activeDevice) return { label: 'No Data', tone: 'warn' as const };
    if (latest.temperature > activeDevice.temp_max)
      return { label: 'Too Warm', tone: 'danger' as const };
    if (latest.temperature < activeDevice.temp_min)
      return { label: 'Too Cool', tone: 'danger' as const };
    return { label: 'Optimal', tone: 'ok' as const };
  }, [latest, activeDevice]);

  const humState = useMemo(() => {
    if (!latest || !activeDevice) return { label: 'No Data', tone: 'warn' as const };
    if (latest.humidity > activeDevice.humidity_max)
      return { label: 'High', tone: 'warn' as const };
    if (latest.humidity < activeDevice.humidity_min)
      return { label: 'Dry', tone: 'warn' as const };
    return { label: 'Optimal', tone: 'ok' as const };
  }, [latest, activeDevice]);

  const overallHealthy = tempState.tone === 'ok' && humState.tone === 'ok';
  const unacknowledgedCount = alerts.filter((a) => !a.acknowledged).length;

  const isOnline = useMemo(() => {
    if (!activeDevice?.last_seen_at) return false;
    return nowMs - new Date(activeDevice.last_seen_at).getTime() < 3 * 60 * 1000;
  }, [activeDevice, nowMs]);

  const handleAcknowledgeAlert = async (alertId: number) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
    if (supabase) {
      const { error } = await supabase
        .from('alerts')
        .update({ acknowledged: true })
        .eq('id', alertId);
      if (error) setDbError(error.message);
    }
  };

  const handleSaveThresholds = async (updates: {
    temp_min: number;
    temp_max: number;
    humidity_min: number;
    humidity_max: number;
  }) => {
    if (!activeDevice) return;
    setDevices((prev) =>
      prev.map((d) =>
        d.device_id === activeDevice.device_id ? { ...d, ...updates } : d
      )
    );
    if (supabase) {
      const { error } = await supabase
        .from('devices')
        .update(updates)
        .eq('device_id', activeDevice.device_id);
      if (error) setDbError(error.message);
    }
  };

  const handleExportCsv = (rowsToExport: SensorReading[]) => {
    if (rowsToExport.length === 0) return;
    const header = 'date,time,device_id,temperature_c,humidity_pct,heat_index_c\n';
    const rows = rowsToExport
      .map((r) => {
        const d = new Date(r.recorded_at);
        const datePart = d.toLocaleDateString('en-CA');
        const timePart = d.toLocaleTimeString('en-GB', { hour12: false });
        return `${datePart},${timePart},${r.device_id},${r.temperature},${r.humidity},${r.heat_index ?? ''}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chicksense-${selectedDeviceId}-${period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const nowDateObj = new Date(nowMs);
  const liveDateStr = nowDateObj.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
  const liveTimeStr = nowDateObj.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const tempScaleMin = activeDevice ? Math.min(15, activeDevice.temp_min - 8) : 15;
  const tempScaleMax = activeDevice ? Math.max(42, activeDevice.temp_max + 7) : 42;

  return (
    <>
      {view === 'landing' ? (
        <LandingPage
          activeDevice={activeDevice}
          latestReading={latest}
          nowMs={nowMs}
          isSupabaseConfigured={isSupabaseConfigured}
          adminUser={adminUser}
          onNavigate={navigate}
        />
      ) : view === 'login' || !adminUser ? (
        <LoginPage
          isSupabaseConfigured={isSupabaseConfigured}
          onLoginSuccess={handleLoginSuccess}
          onBackToLanding={() => navigate('landing')}
        />
      ) : (
        <div className="cs-admin-shell cs-no-print">
          {/* Admin Sidebar */}
          <aside className="cs-sidebar">
            <button
              type="button"
              className="cs-brand-link"
              onClick={() => navigate('landing')}
            >
              <span className="cs-logo-circle">
                <img src="/logo.png" alt="ChickSense logo" />
              </span>
              <div>
                <div className="cs-brand-name">
                  Chick<span>Sense</span>
                </div>
                <div className="cs-brand-tag">Admin Console</div>
              </div>
            </button>

            <nav className="cs-sidebar-nav" aria-label="Admin navigation">
              <div className="cs-nav-label">Monitoring</div>
              <button
                type="button"
                className={`cs-nav-item ${view === 'overview' ? 'is-active' : ''}`}
                onClick={() => navigate('overview')}
              >
                <LayoutDashboard size={16} />
                Dashboard
              </button>
              <button
                type="button"
                className={`cs-nav-item ${view === 'logs' ? 'is-active' : ''}`}
                onClick={() => navigate('logs')}
              >
                <ClipboardList size={16} />
                Logs &amp; Reports
                {unacknowledgedCount > 0 && (
                  <span className="cs-nav-badge">{unacknowledgedCount}</span>
                )}
              </button>

              <div className="cs-nav-label" style={{ marginTop: 10 }}>
                Controls
              </div>
              {activeDevice && (
                <button
                  type="button"
                  className="cs-nav-item"
                  onClick={() => setShowThresholdModal(true)}
                >
                  <SlidersHorizontal size={16} />
                  Safe Thresholds
                </button>
              )}
              <button
                type="button"
                className="cs-nav-item"
                onClick={handlePrintReport}
              >
                <Printer size={16} />
                Print Report
              </button>
              <button
                type="button"
                className="cs-nav-item"
                onClick={() => navigate('landing')}
              >
                <Home size={16} />
                Landing Page
              </button>
            </nav>

            <div className="cs-sidebar-footer">
              <div className="cs-admin-account">
                <div className="cs-admin-account-info">
                  <div className="cs-admin-account-name">{adminUser.full_name}</div>
                  <div className="cs-admin-account-role">
                    @{adminUser.username} · {adminUser.role}
                  </div>
                </div>
                <button
                  type="button"
                  className="cs-btn cs-btn--icon cs-btn--danger-ghost"
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              </div>
              <div className="cs-sidebar-clock">
                <div className="cs-clock-date">{liveDateStr}</div>
                <div className="cs-clock-time">{liveTimeStr}</div>
              </div>
              <span
                className={`cs-pill ${
                  isSupabaseConfigured ? 'cs-pill--live' : 'cs-pill--demo'
                }`}
                style={{ justifyContent: 'center' }}
              >
                <span className="cs-dot cs-dot--pulse" />
                {isSupabaseConfigured ? 'Live · Supabase' : 'Demo Preview'}
              </span>
            </div>
          </aside>

          {/* Main Admin Column */}
          <div className="cs-admin-main">
            {/* Topbar */}
            <header className="cs-topbar">
              <div className="cs-topbar-left">
                <div>
                  <h1 className="cs-topbar-title">
                    {view === 'overview' ? 'Admin Monitoring Dashboard' : 'Sensor Logs & Print Reports'}
                  </h1>
                  <div className="cs-topbar-date">
                    <CalendarClock size={13} />
                    {liveDateStr} · {liveTimeStr}
                  </div>
                </div>
              </div>

              <div className="cs-topbar-actions">
                {devices.length > 0 && (
                  <div className="cs-select-wrap">
                    <select
                      className="cs-select"
                      value={selectedDeviceId}
                      onChange={(e) => handleSelectDevice(e.target.value)}
                      aria-label="Select coop"
                    >
                      {devices.map((d) => (
                        <option key={d.device_id} value={d.device_id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="cs-select-chevron" />
                  </div>
                )}

                <button
                  type="button"
                  className="cs-btn cs-btn--icon"
                  onClick={() => void handleManualRefresh()}
                  disabled={loading}
                  title="Refresh data"
                  aria-label="Refresh data"
                >
                  <RefreshCw size={15} className={loading ? 'cs-spin' : undefined} />
                </button>

                <button
                  type="button"
                  className="cs-btn cs-btn--black"
                  onClick={handlePrintReport}
                >
                  <Printer size={14} />
                  Print Report
                </button>
              </div>
            </header>

            {/* Mobile Nav */}
            <nav className="cs-mobile-nav" aria-label="Mobile admin navigation">
              <button
                type="button"
                className={`cs-btn ${view === 'overview' ? 'cs-btn--black' : ''}`}
                onClick={() => navigate('overview')}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`cs-btn ${view === 'logs' ? 'cs-btn--black' : ''}`}
                onClick={() => navigate('logs')}
              >
                Logs &amp; Reports
              </button>
              {activeDevice && (
                <button
                  type="button"
                  className="cs-btn"
                  onClick={() => setShowThresholdModal(true)}
                >
                  Thresholds
                </button>
              )}
              <button
                type="button"
                className="cs-btn cs-btn--ghost"
                onClick={() => navigate('landing')}
              >
                Home
              </button>
              <button
                type="button"
                className="cs-btn cs-btn--danger-ghost"
                onClick={handleLogout}
              >
                <LogOut size={14} />
                Sign Out
              </button>
            </nav>

            <main className="cs-admin-content">
              {!isSupabaseConfigured && (
                <div className="cs-banner">
                  <span>
                    <strong>Demo Mode:</strong> Simulated multi-year poultry telemetry is active.
                    Copy <code>.env.example</code> to <code>.env</code> with your Supabase
                    credentials to stream live ESP + DHT11 data.
                  </span>
                </div>
              )}

              {dbError && (
                <div
                  className="cs-banner"
                  style={{
                    borderColor: 'var(--temp-border)',
                    background: 'var(--temp-soft)',
                    color: 'var(--temp)',
                  }}
                >
                  <span>
                    <strong>Supabase Setup Needed:</strong> {dbError}. Run{' '}
                    <code>supabase/schema.sql</code> in your Supabase SQL Editor, then click
                    Refresh.
                  </span>
                </div>
              )}

              {/* Context + Daily/Weekly/Monthly/Yearly Switcher */}
              {activeDevice && (
                <section className="cs-period-bar">
                  <div>
                    <h2 className="cs-coop-heading">{activeDevice.name}</h2>
                    <div className="cs-coop-sub">
                      <span>
                        <MapPin size={13} />
                        {activeDevice.location}
                      </span>
                      <span>
                        <Wifi size={13} />
                        {isOnline ? 'ESP Online' : 'ESP Offline'} · Last sync{' '}
                        {timeAgo(activeDevice.last_seen_at, nowMs)}
                      </span>
                    </div>
                  </div>

                  <div className="cs-segmented" role="group" aria-label="Monitoring period">
                    {PERIOD_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        className={period === opt.key ? 'is-active' : undefined}
                        onClick={() => handlePeriodChange(opt.key)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Period Summary Strip (Daily / Weekly / Monthly / Yearly stats) */}
              <section className="cs-period-kpis">
                <div className="cs-kpi-tile">
                  <div className="cs-kpi-label">{period} Avg Temp</div>
                  <div className="cs-kpi-val" style={{ color: 'var(--temp)' }}>
                    {periodStats.avgTemp != null ? `${periodStats.avgTemp.toFixed(1)}°C` : '—'}
                  </div>
                  <div className="cs-kpi-sub">
                    Min {periodStats.minTemp?.toFixed(1) ?? '—'}° · Max{' '}
                    {periodStats.maxTemp?.toFixed(1) ?? '—'}°
                  </div>
                </div>

                <div className="cs-kpi-tile">
                  <div className="cs-kpi-label">{period} Avg Humidity</div>
                  <div className="cs-kpi-val" style={{ color: 'var(--hum)' }}>
                    {periodStats.avgHum != null ? `${periodStats.avgHum.toFixed(1)}%` : '—'}
                  </div>
                  <div className="cs-kpi-sub">
                    Min {periodStats.minHum?.toFixed(0) ?? '—'}% · Max{' '}
                    {periodStats.maxHum?.toFixed(0) ?? '—'}%
                  </div>
                </div>

                <div className="cs-kpi-tile">
                  <div className="cs-kpi-label">Logged Readings</div>
                  <div className="cs-kpi-val">{periodStats.totalSamples}</div>
                  <div className="cs-kpi-sub">{getPeriodLabel(period)}</div>
                </div>

                <div className="cs-kpi-tile">
                  <div className="cs-kpi-label">Threshold Alerts</div>
                  <div
                    className="cs-kpi-val"
                    style={{
                      color:
                        periodStats.outOfRangeCount > 0 ? 'var(--amber)' : 'var(--brand)',
                    }}
                  >
                    {periodStats.outOfRangeCount}
                  </div>
                  <div className="cs-kpi-sub">
                    {periodStats.outOfRangeCount === 0
                      ? 'All readings optimal'
                      : 'Out-of-range events'}
                  </div>
                </div>
              </section>

              {view === 'overview' ? (
                <>
                  {/* Real-time Metric Cards */}
                  <section className="cs-metrics-grid">
                    {/* Live Temperature */}
                    <article className="cs-card">
                      <div className="cs-metric-top">
                        <span className="cs-metric-label">
                          <span className="cs-icon-badge cs-icon-badge--temp">
                            <Thermometer size={16} />
                          </span>
                          Live Temperature
                        </span>
                        <span className={`cs-status-tag cs-status-tag--${tempState.tone}`}>
                          {tempState.label}
                        </span>
                      </div>

                      <div className="cs-metric-value-row">
                        <div className="cs-metric-value">
                          {latest ? latest.temperature.toFixed(1) : '--.-'}
                          <span className="cs-metric-unit">°C</span>
                        </div>
                        {tempDelta !== null && (
                          <span className="cs-delta">
                            {tempDelta > 0 ? `+${tempDelta}` : tempDelta}°C vs prev
                          </span>
                        )}
                      </div>

                      {activeDevice && (
                        <div className="cs-range-wrap">
                          <div className="cs-range-track">
                            <div
                              className="cs-range-safe cs-range-safe--temp"
                              style={{
                                left: `${clampPct(activeDevice.temp_min, tempScaleMin, tempScaleMax)}%`,
                                width: `${
                                  clampPct(activeDevice.temp_max, tempScaleMin, tempScaleMax) -
                                  clampPct(activeDevice.temp_min, tempScaleMin, tempScaleMax)
                                }%`,
                              }}
                            />
                            {latest && (
                              <div
                                className="cs-range-marker"
                                style={{
                                  left: `${clampPct(latest.temperature, tempScaleMin, tempScaleMax)}%`,
                                  background: '#d93829',
                                }}
                              />
                            )}
                          </div>
                          <div className="cs-range-labels">
                            <span>Min {activeDevice.temp_min.toFixed(1)}°C</span>
                            <span>Max {activeDevice.temp_max.toFixed(1)}°C</span>
                          </div>
                        </div>
                      )}
                    </article>

                    {/* Live Humidity */}
                    <article className="cs-card">
                      <div className="cs-metric-top">
                        <span className="cs-metric-label">
                          <span className="cs-icon-badge cs-icon-badge--hum">
                            <Droplets size={16} />
                          </span>
                          Live Humidity
                        </span>
                        <span className={`cs-status-tag cs-status-tag--${humState.tone}`}>
                          {humState.label}
                        </span>
                      </div>

                      <div className="cs-metric-value-row">
                        <div className="cs-metric-value">
                          {latest ? latest.humidity.toFixed(0) : '--'}
                          <span className="cs-metric-unit">%</span>
                        </div>
                        {humDelta !== null && (
                          <span className="cs-delta">
                            {humDelta > 0 ? `+${humDelta}` : humDelta}% vs prev
                          </span>
                        )}
                      </div>

                      {activeDevice && (
                        <div className="cs-range-wrap">
                          <div className="cs-range-track">
                            <div
                              className="cs-range-safe cs-range-safe--hum"
                              style={{
                                left: `${clampPct(activeDevice.humidity_min, 0, 100)}%`,
                                width: `${
                                  clampPct(activeDevice.humidity_max, 0, 100) -
                                  clampPct(activeDevice.humidity_min, 0, 100)
                                }%`,
                              }}
                            />
                            {latest && (
                              <div
                                className="cs-range-marker"
                                style={{
                                  left: `${clampPct(latest.humidity, 0, 100)}%`,
                                  background: '#2389d4',
                                }}
                              />
                            )}
                          </div>
                          <div className="cs-range-labels">
                            <span>Min {activeDevice.humidity_min.toFixed(0)}%</span>
                            <span>Max {activeDevice.humidity_max.toFixed(0)}%</span>
                          </div>
                        </div>
                      )}
                    </article>

                    {/* Climate Status Summary */}
                    <article className="cs-card">
                      <div className="cs-metric-top">
                        <span className="cs-metric-label">
                          <span className="cs-icon-badge cs-icon-badge--brand">
                            <Radio size={16} />
                          </span>
                          Brooder Health
                        </span>
                        <span
                          className={`cs-status-tag ${
                            overallHealthy ? 'cs-status-tag--ok' : 'cs-status-tag--warn'
                          }`}
                        >
                          {overallHealthy ? 'Healthy' : 'Check Coop'}
                        </span>
                      </div>

                      <div className="cs-summary-rows">
                        <div className="cs-summary-row">
                          <span>Heat Index</span>
                          <strong>
                            {latest?.heat_index != null
                              ? `${latest.heat_index.toFixed(1)}°C`
                              : '—'}
                          </strong>
                        </div>
                        <div className="cs-summary-row">
                          <span>Device ID</span>
                          <strong>{activeDevice?.device_id ?? '—'}</strong>
                        </div>
                        <div className="cs-summary-row">
                          <span>Unread Alerts</span>
                          <strong>{unacknowledgedCount}</strong>
                        </div>
                        <div className="cs-summary-row">
                          <span>Last Reading</span>
                          <strong>
                            {latest
                              ? new Date(latest.recorded_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </strong>
                        </div>
                      </div>
                    </article>
                  </section>

                  {/* Trend Chart */}
                  {activeDevice && (
                    <section className="cs-card">
                      <div className="cs-card-head">
                        <div>
                          <h2 className="cs-card-title">
                            Climate Trend · {getPeriodLabel(period)}
                          </h2>
                          <p className="cs-card-sub">
                            {period === 'daily'
                              ? 'High-resolution temperature & humidity readings'
                              : period === 'yearly'
                                ? 'Monthly averaged temperature & humidity across 12 months'
                                : 'Daily averaged temperature & humidity'}
                          </p>
                        </div>

                        <div className="cs-segmented" role="group" aria-label="Chart metric">
                          {(
                            [
                              ['both', 'Both'],
                              ['temperature', 'Temp'],
                              ['humidity', 'Humidity'],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              className={metric === key ? 'is-active' : undefined}
                              onClick={() => setMetric(key)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <TrendChart
                        points={chartPoints}
                        metric={metric}
                        device={activeDevice}
                      />
                    </section>
                  )}

                  {/* Bottom Grid: Paginated Logs Preview + Alerts & Targets */}
                  <section className="cs-bottom-grid">
                    <LogsPanel
                      readings={periodReadings}
                      device={activeDevice}
                      period={period}
                      onPeriodChange={handlePeriodChange}
                      onPrint={handlePrintReport}
                      onExportCsv={handleExportCsv}
                      title="Timestamped Sensor Logs"
                      defaultPageSize={8}
                      compact
                    />

                    <div className="cs-right-stack">
                      <article className="cs-card">
                        <div className="cs-card-head">
                          <div>
                            <h2 className="cs-card-title">Threshold Alerts</h2>
                            <p className="cs-card-sub">
                              {unacknowledgedCount > 0
                                ? `${unacknowledgedCount} active alert${unacknowledgedCount > 1 ? 's' : ''}`
                                : 'All alerts acknowledged'}
                            </p>
                          </div>
                          <Bell size={16} color="#737373" />
                        </div>

                        {alerts.length === 0 ? (
                          <div className="cs-empty">No threshold alerts recorded.</div>
                        ) : (
                          <div className="cs-alert-list">
                            {alerts.slice(0, 5).map((alert) => (
                              <div
                                key={alert.id}
                                className={`cs-alert-item ${
                                  !alert.acknowledged
                                    ? alert.severity === 'critical'
                                      ? 'cs-alert-item--critical'
                                      : 'cs-alert-item--active'
                                    : ''
                                }`}
                              >
                                <div>
                                  <div className="cs-alert-msg">{alert.message}</div>
                                  <div className="cs-alert-time">
                                    {timeAgo(alert.created_at, nowMs)} ·{' '}
                                    {alert.acknowledged ? 'Acknowledged' : alert.severity}
                                  </div>
                                </div>
                                {!alert.acknowledged && (
                                  <button
                                    type="button"
                                    className="cs-btn cs-btn--ghost"
                                    onClick={() => void handleAcknowledgeAlert(alert.id)}
                                  >
                                    <Check size={14} />
                                    Ack
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </article>

                      {activeDevice && (
                        <article className="cs-card">
                          <div className="cs-card-head" style={{ marginBottom: 12 }}>
                            <div>
                              <h2 className="cs-card-title">Safe Thresholds</h2>
                              <p className="cs-card-sub">{activeDevice.name}</p>
                            </div>
                            <button
                              type="button"
                              className="cs-btn cs-btn--ghost"
                              onClick={() => setShowThresholdModal(true)}
                            >
                              Edit
                            </button>
                          </div>

                          <div className="cs-target-grid">
                            <div className="cs-target-box">
                              <div className="cs-target-box-label">Temperature</div>
                              <div className="cs-target-box-val">
                                {activeDevice.temp_min.toFixed(1)}° –{' '}
                                {activeDevice.temp_max.toFixed(1)}°C
                              </div>
                            </div>
                            <div className="cs-target-box">
                              <div className="cs-target-box-label">Humidity</div>
                              <div className="cs-target-box-val">
                                {activeDevice.humidity_min.toFixed(0)}% –{' '}
                                {activeDevice.humidity_max.toFixed(0)}%
                              </div>
                            </div>
                          </div>
                        </article>
                      )}
                    </div>
                  </section>
                </>
              ) : (
                /* Dedicated Full Logs & Reports View */
                <LogsPanel
                  readings={periodReadings}
                  device={activeDevice}
                  period={period}
                  onPeriodChange={handlePeriodChange}
                  onPrint={handlePrintReport}
                  onExportCsv={handleExportCsv}
                  title="Complete Sensor Logs & Printable Reports"
                  defaultPageSize={10}
                />
              )}
            </main>
          </div>
        </div>
      )}

      {/* Print-only executive report (rendered automatically during window.print()) */}
      {adminUser && (
        <PrintReport
          device={activeDevice}
          period={period}
          stats={periodStats}
          chartPoints={chartPoints}
          readings={periodReadings}
          generatedAtMs={nowMs}
        />
      )}

      {adminUser && showThresholdModal && activeDevice && (
        <ThresholdModal
          device={activeDevice}
          onClose={() => setShowThresholdModal(false)}
          onSave={handleSaveThresholds}
        />
      )}
    </>
  );
}

export default App;
