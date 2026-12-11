import { supabase } from './supabase';
import type { AdminUser } from '../types/chicksense';

const SESSION_KEY = 'chicksense_admin_session_v1';

export interface LoginResult {
  user: AdminUser | null;
  error: string | null;
}

const DEMO_ADMIN: AdminUser = {
  id: 1,
  username: 'admin',
  email: 'admin@chicksense.farm',
  full_name: 'Farm Administrator',
  role: 'admin',
  last_login_at: null,
  created_at: new Date().toISOString(),
};

function isValidAdminUser(value: unknown): value is AdminUser {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AdminUser>;
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.username === 'string' &&
    typeof candidate.email === 'string' &&
    typeof candidate.full_name === 'string' &&
    typeof candidate.role === 'string'
  );
}

export function getStoredAdminSession(): AdminUser | null {
  try {
    const raw =
      window.localStorage.getItem(SESSION_KEY) ?? window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isValidAdminUser(parsed)) return parsed;
    clearAdminSession();
    return null;
  } catch {
    return null;
  }
}

export function saveAdminSession(user: AdminUser, rememberMe: boolean): void {
  try {
    clearAdminSession();
    const serialized = JSON.stringify(user);
    if (rememberMe) {
      window.localStorage.setItem(SESSION_KEY, serialized);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, serialized);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearAdminSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function loginAdmin(identifier: string, password: string): Promise<LoginResult> {
  const trimmedId = identifier.trim();
  if (!trimmedId || !password) {
    return { user: null, error: 'Please enter both username/email and password.' };
  }

  // Demo mode authentication (when Supabase env vars are not configured)
  if (!supabase) {
    const matchesId =
      trimmedId.toLowerCase() === DEMO_ADMIN.username.toLowerCase() ||
      trimmedId.toLowerCase() === DEMO_ADMIN.email.toLowerCase();
    if (matchesId && password === 'admin123') {
      return {
        user: {
          ...DEMO_ADMIN,
          last_login_at: new Date().toISOString(),
        },
        error: null,
      };
    }
    return {
      user: null,
      error: 'Invalid credentials. In Demo Mode use admin / admin123.',
    };
  }

  // Primary path: secure server-side Postgres RPC (verify_admin_login)
  const { data: rpcData, error: rpcError } = await supabase.rpc('verify_admin_login', {
    p_identifier: trimmedId,
    p_password: password,
  });

  if (!rpcError) {
    const rows = Array.isArray(rpcData) ? rpcData : rpcData ? [rpcData] : [];
    if (rows.length > 0 && isValidAdminUser(rows[0])) {
      return { user: rows[0], error: null };
    }
    return { user: null, error: 'Invalid username/email or password.' };
  }

  // Graceful fallback if the updated supabase/schema.sql RPC hasn't been applied yet
  const isMissingRpc =
    rpcError.code === 'PGRST202' ||
    rpcError.code === '42883' ||
    rpcError.message.toLowerCase().includes('verify_admin_login');

  if (!isMissingRpc) {
    return { user: null, error: rpcError.message };
  }

  const lookupColumn = trimmedId.includes('@') ? 'email' : 'username';
  const { data: adminRows, error: queryError } = await supabase
    .from('admins')
    .select('id, username, email, password, full_name, role, created_at')
    .eq(lookupColumn, lookupColumn === 'email' ? trimmedId.toLowerCase() : trimmedId)
    .limit(1);

  if (queryError) {
    return {
      user: null,
      error: `Database error: ${queryError.message}. Run supabase/schema.sql in Supabase SQL Editor.`,
    };
  }

  const matched = adminRows?.[0] as
    | (AdminUser & { password?: string })
    | undefined;

  if (!matched || matched.password !== password) {
    return { user: null, error: 'Invalid username/email or password.' };
  }

  const safeUser: AdminUser = {
    id: matched.id,
    username: matched.username,
    email: matched.email,
    full_name: matched.full_name,
    role: matched.role,
    last_login_at: new Date().toISOString(),
    created_at: matched.created_at,
  };

  return { user: safeUser, error: null };
}
