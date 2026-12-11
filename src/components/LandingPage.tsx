import {
  ArrowRight,
  CalendarRange,
  ClipboardList,
  Droplets,
  LayoutDashboard,
  LogIn,
  Printer,
  Radio,
  Thermometer,
  Wifi,
} from 'lucide-react';
import type { AdminUser, AppView, Device, SensorReading } from '../types/chicksense';

interface LandingPageProps {
  activeDevice: Device | null;
  latestReading: SensorReading | null;
  nowMs: number;
  isSupabaseConfigured: boolean;
  adminUser: AdminUser | null;
  onNavigate: (view: AppView) => void;
}

export function LandingPage({
  activeDevice,
  latestReading,
  nowMs,
  isSupabaseConfigured,
  adminUser,
  onNavigate,
}: LandingPageProps) {
  const nowDate = new Date(nowMs);
  const formattedDate = nowDate.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = nowDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="cs-landing cs-no-print">
      {/* Top Navbar */}
      <header className="cs-landing-nav">
        <div className="cs-landing-nav-inner">
          <button
            type="button"
            className="cs-brand-link"
            onClick={() => onNavigate('landing')}
          >
            <span className="cs-logo-circle">
              <img src="/logo.png" alt="ChickSense logo" />
            </span>
            <div>
              <div className="cs-brand-name">
                Chick<span>Sense</span>
              </div>
              <div className="cs-brand-tag">Minimalist Farm Monitoring</div>
            </div>
          </button>

          <nav className="cs-landing-links">
            <button
              type="button"
              className="cs-btn cs-btn--ghost"
              onClick={() => onNavigate('logs')}
            >
              Logs &amp; Reports
            </button>
            <button
              type="button"
              className="cs-btn cs-btn--black"
              onClick={() => onNavigate(adminUser ? 'overview' : 'login')}
            >
              {adminUser ? <LayoutDashboard size={15} /> : <LogIn size={15} />}
              {adminUser ? 'Admin Dashboard' : 'Admin Login'}
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="cs-hero">
        <div>
          <span className="cs-hero-eyebrow">
            <span className="cs-dot cs-dot--pulse" />
            ESP32 / ESP8266 · DHT11 · LCD 16×2 · Supabase
          </span>
          <h1 className="cs-hero-title">
            Precision climate monitoring for <span>healthier flocks.</span>
          </h1>
          <p className="cs-hero-desc">
            ChickSense continuously tracks poultry brooder temperature and humidity in real
            time—complete with timestamped logs, daily to yearly analytics, and print-ready
            farm reports.
          </p>

          <div className="cs-hero-actions">
            <button
              type="button"
              className="cs-btn cs-btn--black cs-btn--lg"
              onClick={() => onNavigate(adminUser ? 'overview' : 'login')}
            >
              {adminUser ? 'Open Admin Dashboard' : 'Sign In to Dashboard'}
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="cs-btn cs-btn--lg"
              onClick={() => onNavigate('logs')}
            >
              <ClipboardList size={16} />
              View Sensor Logs
            </button>
          </div>

          <div className="cs-hero-meta">
            <span>
              <strong>24/7</strong> Automated Logging
            </span>
            <span>
              <strong>4 Views</strong> Daily · Weekly · Monthly · Yearly
            </span>
            <span>
              <strong>Print Ready</strong> A4 Farm Reports
            </span>
          </div>
        </div>

        {/* Crisp Black-and-White Live Snapshot Card */}
        <div className="cs-preview-card">
          <div className="cs-preview-top">
            <div className="cs-preview-brand">
              <span className="cs-logo-circle cs-logo-circle--lg">
                <img src="/logo.png" alt="ChickSense emblem" />
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#0a0a0a' }}>
                  {activeDevice?.name ?? 'Brooder House 1'}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#737373' }}>
                  {activeDevice?.location ?? 'Coop A · North Wing'}
                </div>
              </div>
            </div>
            <div className="cs-preview-clock">
              <div>{formattedDate}</div>
              <div style={{ color: '#0a0a0a', fontWeight: 600 }}>{formattedTime}</div>
            </div>
          </div>

          <div className="cs-preview-metrics">
            <div className="cs-preview-stat">
              <div className="cs-preview-stat-head">
                <span>Temperature</span>
                <Thermometer size={15} color="#d93829" />
              </div>
              <div className="cs-preview-num">
                {latestReading ? `${latestReading.temperature.toFixed(1)}°C` : '--.-°C'}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#737373', marginTop: 4 }}>
                Safe {activeDevice ? `${activeDevice.temp_min}–${activeDevice.temp_max}°C` : '30–35°C'}
              </div>
            </div>

            <div className="cs-preview-stat">
              <div className="cs-preview-stat-head">
                <span>Humidity</span>
                <Droplets size={15} color="#2389d4" />
              </div>
              <div className="cs-preview-num">
                {latestReading ? `${latestReading.humidity.toFixed(0)}%` : '--%'}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#737373', marginTop: 4 }}>
                Safe{' '}
                {activeDevice
                  ? `${activeDevice.humidity_min}–${activeDevice.humidity_max}%`
                  : '50–70%'}
              </div>
            </div>
          </div>

          <div className="cs-preview-strip">
            <span>
              <Wifi size={14} color="#6ee787" />
              {isSupabaseConfigured ? 'Live Supabase Telemetry' : 'Demo Telemetry Active'}
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
              {activeDevice?.device_id ?? 'chicksense-01'}
            </span>
          </div>
        </div>
      </section>

      {/* Capabilities Section */}
      <section className="cs-landing-section">
        <div className="cs-landing-inner">
          <div className="cs-section-head">
            <div className="cs-section-kicker">Core Monitoring System</div>
            <h2 className="cs-section-title">Everything needed to run a stable brooder</h2>
            <p className="cs-section-desc">
              Designed for clarity in poultry operations—minimalist black-and-white contrast
              paired with instant color cues for temperature, humidity, and flock safety.
            </p>
          </div>

          <div className="cs-feature-grid">
            <article className="cs-feature-card">
              <div
                className="cs-feature-icon"
                style={{ background: 'var(--temp-soft)', color: 'var(--temp)' }}
              >
                <Radio size={18} />
              </div>
              <h3>Live ESP + DHT11 Sync</h3>
              <p>
                Streams temperature, humidity, and heat index straight from your ESP node and
                16×2 LCD into Supabase Realtime.
              </p>
            </article>

            <article className="cs-feature-card">
              <div
                className="cs-feature-icon"
                style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}
              >
                <CalendarRange size={18} />
              </div>
              <h3>Daily to Yearly Trends</h3>
              <p>
                Switch cleanly across Daily, Weekly, Monthly, and Yearly charts with automatic
                min, max, and average climate summaries.
              </p>
            </article>

            <article className="cs-feature-card">
              <div
                className="cs-feature-icon"
                style={{ background: 'var(--hum-soft)', color: 'var(--hum)' }}
              >
                <ClipboardList size={18} />
              </div>
              <h3>Paginated Date &amp; Time Logs</h3>
              <p>
                Browse every timestamped reading with status filtering, date search, CSV export,
                and clean page-by-page navigation.
              </p>
            </article>

            <article className="cs-feature-card">
              <div
                className="cs-feature-icon"
                style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}
              >
                <Printer size={18} />
              </div>
              <h3>Print-Ready Farm Reports</h3>
              <p>
                Generate clean A4 environmental reports with summary metrics, trend curves, and
                formatted log tables in one click.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="cs-landing-section cs-landing-section--white">
        <div className="cs-landing-inner">
          <div className="cs-landing-cta">
            <div>
              <h2>Ready to monitor your coop climate?</h2>
              <p>
                Open the ChickSense Admin Dashboard to inspect live telemetry, browse historical
                logs, and print farm reports.
              </p>
            </div>
            <button
              type="button"
              className="cs-btn cs-btn--brand cs-btn--lg"
              onClick={() => onNavigate(adminUser ? 'overview' : 'login')}
            >
              {adminUser ? 'Launch Admin Dashboard' : 'Sign In as Admin'}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>

      <footer className="cs-landing-footer">
        <div className="cs-landing-footer-inner">
          <span>ChickSense © {nowDate.getFullYear()} · Poultry Farm Environmental Monitoring</span>
          <span>ESP32 / ESP8266 · DHT11 · LCD 16×2 I2C · Supabase</span>
        </div>
      </footer>
    </div>
  );
}
