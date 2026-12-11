import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';
import { loginAdmin } from '../lib/auth';
import type { AdminUser } from '../types/chicksense';

interface LoginPageProps {
  isSupabaseConfigured: boolean;
  onLoginSuccess: (user: AdminUser, rememberMe: boolean) => void;
  onBackToLanding: () => void;
}

export function LoginPage({
  isSupabaseConfigured,
  onLoginSuccess,
  onBackToLanding,
}: LoginPageProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await loginAdmin(identifier, password);
      if (result.error || !result.user) {
        setError(result.error ?? 'Unable to sign in. Please try again.');
        return;
      }
      onLoginSuccess(result.user, rememberMe);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cs-auth-page cs-no-print">
      <header className="cs-auth-header">
        <button
          type="button"
          className="cs-brand-link"
          onClick={onBackToLanding}
        >
          <span className="cs-logo-circle">
            <img src="/logo.png" alt="ChickSense logo" />
          </span>
          <div>
            <div className="cs-brand-name">
              Chick<span>Sense</span>
            </div>
            <div className="cs-brand-tag">Admin Access</div>
          </div>
        </button>

        <button
          type="button"
          className="cs-btn cs-btn--ghost"
          onClick={onBackToLanding}
        >
          <ArrowLeft size={15} />
          Back to Home
        </button>
      </header>

      <main className="cs-auth-main">
        <div className="cs-auth-card">
          <div className="cs-auth-card-head">
            <span className="cs-auth-badge">
              <ShieldCheck size={14} />
              Farm Admin Console
            </span>
            <h1 className="cs-auth-title">Sign in to ChickSense</h1>
            <p className="cs-auth-sub">
              Enter your administrator username or email to access live telemetry,
              safe thresholds, sensor logs, and printable reports.
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="cs-auth-hint">
              <strong>Demo Mode:</strong> Sign in with username{' '}
              <code>admin</code> (or <code>admin@chicksense.farm</code>) and
              password <code>admin123</code>.
            </div>
          )}

          {error && (
            <div className="cs-auth-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <form className="cs-auth-form" onSubmit={handleSubmit}>
            <div className="cs-auth-field">
              <label htmlFor="cs-login-id">Username or Email</label>
              <div className="cs-input-wrap">
                <User size={15} className="cs-input-icon" />
                <input
                  id="cs-login-id"
                  type="text"
                  autoComplete="username"
                  placeholder="admin or admin@chicksense.farm"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  disabled={submitting}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="cs-auth-field">
              <label htmlFor="cs-login-password">Password</label>
              <div className="cs-input-wrap">
                <Lock size={15} className="cs-input-icon" />
                <input
                  id="cs-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
                <button
                  type="button"
                  className="cs-input-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <label className="cs-remember-row">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={submitting}
              />
              <span>Keep me signed in on this browser</span>
            </label>

            <button
              type="submit"
              className="cs-btn cs-btn--black cs-btn--lg cs-auth-submit"
              disabled={submitting}
            >
              <LogIn size={16} />
              {submitting ? 'Signing in…' : 'Sign In to Dashboard'}
            </button>
          </form>

          <div className="cs-auth-footer">
            <span
              className={`cs-pill ${
                isSupabaseConfigured ? 'cs-pill--live' : 'cs-pill--demo'
              }`}
            >
              <span className="cs-dot cs-dot--pulse" />
              {isSupabaseConfigured ? 'Connected · Supabase' : 'Demo Preview'}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
