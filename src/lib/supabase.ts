import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { ScopedEmployeeSession } from '../types/manager';
import supabaseConfig from '../../supabase-config.json';

function readViteEnv(getter: () => string | undefined): string {
  try {
    const val = getter();
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

function isUsablePublicKey(val: string | undefined): boolean {
  const clean = (val || '').trim();
  return Boolean(clean && clean !== 'MY_SUPABASE_ANON_KEY' && clean.length > 20);
}

const rawSupabaseUrl = readViteEnv(() => import.meta.env.VITE_SUPABASE_URL);
const fallbackSupabaseUrl =
  typeof supabaseConfig?.url === 'string' && /^https?:\/\//i.test(supabaseConfig.url)
    ? supabaseConfig.url
    : 'https://vlwgmbkadivchriafsca.supabase.co';
export const SUPABASE_URL = /^https?:\/\//i.test(rawSupabaseUrl)
  ? rawSupabaseUrl
  : fallbackSupabaseUrl;

const rawEnvAnonKey = readViteEnv(() => import.meta.env.VITE_SUPABASE_ANON_KEY);
export const SUPABASE_ANON_KEY = isUsablePublicKey(rawEnvAnonKey)
  ? rawEnvAnonKey
  : isUsablePublicKey(supabaseConfig?.publishableKey)
    ? supabaseConfig.publishableKey.trim()
    : '';

export const SUPABASE_REST_URL = `${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/`;

const EMPLOYEE_SESSION_STORAGE_KEY = 'manager_scoped_employee_session_v1';
const REMEMBERED_OWNER_EMAIL_KEY = 'manager_remembered_owner_email_v1';
const SAVED_EMPLOYEE_LOGIN_KEY = 'manager_saved_employee_hint_v1';

export interface SavedEmployeeLoginHint {
  email: string;
  employmentCode: string;
  employeeName?: string;
  orgName?: string;
  firstLoginVerified?: boolean;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    /^https?:\/\//i.test(SUPABASE_URL) && isUsablePublicKey(SUPABASE_ANON_KEY),
  );
}

export const supabase: SupabaseClient | null = (() => {
  if (!isSupabaseConfigured()) return null;
  try {
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        flowType: 'pkce',
        detectSessionInUrl: false,
        storageKey: 'manager-supabase-auth',
      },
    });
  } catch {
    return null;
  }
})();

let authChallengeInProgress = false;

export function isAuthChallengeInProgress(): boolean {
  return authChallengeInProgress;
}

export function setAuthChallengeInProgress(active: boolean): void {
  authChallengeInProgress = active;
}

/**
 * Ephemeral non-persistent client used strictly to validate password credentials
 * without triggering global onAuthStateChange before the 6-digit verifyOtp step finishes.
 */
function createEphemeralAuthClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'يرجى إضافة مفتاح Supabase العام (VITE_SUPABASE_ANON_KEY) في ملف البيئة لتفعيل الاتصال بقاعدة البيانات.',
    );
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function getApiBaseUrl(): string {
  const configured = readViteEnv(() => import.meta.env.VITE_API_BASE_URL);
  return /^https?:\/\//i.test(configured) ? configured.replace(/\/$/, '') : '';
}

export function isStandaloneApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || proto === 'capacitor:' || proto === 'file:');
}

export function getStoredEmployeeSession(): ScopedEmployeeSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(EMPLOYEE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ScopedEmployeeSession;
    if (!parsed?.sessionToken || !parsed?.orgId || !parsed?.employee) return null;
    if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) {
      window.localStorage.removeItem(EMPLOYEE_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredEmployeeSession(session: ScopedEmployeeSession | null): void {
  if (typeof window === 'undefined') return;
  if (!session) {
    window.localStorage.removeItem(EMPLOYEE_SESSION_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(EMPLOYEE_SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function getRememberedOwnerEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(REMEMBERED_OWNER_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function setRememberedOwnerEmail(email: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = email.trim();
    if (!clean) {
      window.localStorage.removeItem(REMEMBERED_OWNER_EMAIL_KEY);
    } else {
      window.localStorage.setItem(REMEMBERED_OWNER_EMAIL_KEY, clean);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getSavedEmployeeLoginHint(): SavedEmployeeLoginHint | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_EMPLOYEE_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedEmployeeLoginHint;
    if (!parsed?.email && !parsed?.employmentCode) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSavedEmployeeLoginHint(hint: SavedEmployeeLoginHint | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!hint) {
      window.localStorage.removeItem(SAVED_EMPLOYEE_LOGIN_KEY);
    } else {
      window.localStorage.setItem(SAVED_EMPLOYEE_LOGIN_KEY, JSON.stringify(hint));
    }
  } catch {
    // ignore storage errors
  }
}

function assertSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'يرجى إضافة مفتاح Supabase العام (VITE_SUPABASE_ANON_KEY) في ملف البيئة لتفعيل الاتصال بقاعدة البيانات.',
    );
  }
  return supabase;
}

export async function testSupabaseConnection(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      return true;
    }
    const { error } = await supabase.from('organizations').select('id').limit(1);
    return !error || error.code === 'PGRST116' || error.code === '42501';
  } catch {
    return false;
  }
}

export async function getCurrentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function getCurrentSupabaseUser(): Promise<User | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const base = getApiBaseUrl();
  const targetUrl = input.startsWith('http') ? input : `${base}${input}`;
  const headers = new Headers(init.headers);

  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      headers.set('Authorization', `Bearer ${data.session.access_token}`);
    }
  }
  const empSession = getStoredEmployeeSession();
  if (!headers.has('Authorization') && empSession?.sessionToken) {
    headers.set('X-Employee-Session', empSession.sessionToken);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(targetUrl, { ...init, headers });
}

export function translateSupabaseErrorAr(error: unknown): string {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error ?? '');

  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد البريد الإلكتروني برمز التحقق المكون من 6 أرقام أولاً.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً.';
  }
  if (lower.includes('password should be at least')) {
    return 'كلمة المرور ضعيفة؛ يجب أن تتكون من 6 أحرف على الأقل.';
  }
  if (lower.includes('token has expired') || lower.includes('otp_expired')) {
    return 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد.';
  }
  if (lower.includes('invalid token') || lower.includes('invalid otp') || lower.includes('token is invalid')) {
    return 'رمز التحقق المكون من 6 أرقام غير صحيح.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('security purposes')) {
    return 'تم إرسال طلبات كثيرة متتالية. يرجى الانتظار دقيقة ثم المحاولة مجدداً.';
  }
  if (lower.includes('new password should be different')) {
    return 'يجب أن تكون كلمة المرور الجديدة مختلفة عن كلمة المرور السابقة.';
  }
  if (lower.includes('provider is not enabled')) {
    return 'تسجيل الدخول عبر Google غير مفعّل بعد في إعدادات Supabase Auth.';
  }
  if (lower.includes('access_denied')) {
    return 'تم إلغاء عملية تسجيل الدخول عبر Google.';
  }
  if (lower.includes('code verifier') || lower.includes('both auth code and code verifier')) {
    return 'انتهت جلسة التحقق من Google أو تم فتح رابط العودة من متصفح مختلف. يرجى المحاولة مجدداً.';
  }
  if (lower.includes('signups not allowed for otp')) {
    return 'لا يوجد حساب مسجل بهذا البريد الإلكتروني.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'تعذر الاتصال بخادم Supabase. تحقق من اتصال الإنترنت.';
  }
  return msg || 'حدث خطأ غير متوقع في المصادقة.';
}

export function normalizeSixDigitOtp(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

/**
 * Step 1 of Owner Login: verify email + password using an isolated non-persistent client,
 * then dispatch a 6-digit email OTP (to be verified via verifyOtp).
 */
export async function startOwnerLoginWithEmailOtp(
  email: string,
  password: string,
): Promise<{ email: string; otpType: 'email' | 'signup'; needsEmailConfirmation: boolean }> {
  const client = assertSupabase();
  const ephemeral = createEphemeralAuthClient();
  const cleanEmail = email.trim();
  const { error: passErr } = await ephemeral.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (passErr) {
    const errMsg = (passErr.message || '').toLowerCase();
    if (errMsg.includes('email not confirmed')) {
      const { error: resendErr } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
      });
      if (resendErr) throw resendErr;
      return { email: cleanEmail, otpType: 'signup', needsEmailConfirmation: true };
    }
    throw passErr;
  }

  const { error: otpErr } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: { shouldCreateUser: false },
  });
  if (otpErr) {
    throw otpErr;
  }
  return { email: cleanEmail, otpType: 'email', needsEmailConfirmation: false };
}

/**
 * Direct Owner Login via 6-digit Email OTP (no password required before OTP).
 */
export async function startOwnerDirectEmailOtp(
  email: string,
): Promise<{ email: string; otpType: 'email' }> {
  const client = assertSupabase();
  const cleanEmail = email.trim();
  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: { shouldCreateUser: false },
  });
  if (error) {
    throw error;
  }
  return { email: cleanEmail, otpType: 'email' };
}

/**
 * Owner Registration: creates account and triggers 6-digit email verification code (no confirmation link).
 */
export async function startOwnerRegisterWithOtp(
  email: string,
  password: string,
  displayName: string,
): Promise<{ email: string; otpType: 'signup' | 'email' }> {
  const client = assertSupabase();
  const cleanEmail = email.trim();
  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        display_name: displayName.trim(),
      },
    },
  });
  if (error) {
    throw error;
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول أو استعادة كلمة المرور.');
  }

  // If Supabase auto-confirmed the account immediately, force a 6-digit email OTP challenge
  if (data.session) {
    await client.auth.signOut({ scope: 'local' });
    const { error: otpErr } = await client.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: false },
    });
    if (otpErr) throw otpErr;
    return { email: cleanEmail, otpType: 'email' };
  }

  return { email: cleanEmail, otpType: 'signup' };
}

/**
 * Step 2 of Owner Login/Register: verify the 6-digit email OTP code via supabase.auth.verifyOtp.
 */
export async function verifyOwnerEmailOtp(params: {
  email: string;
  token: string;
  otpType: 'email' | 'signup';
}): Promise<Session | null> {
  const client = assertSupabase();
  const cleanEmail = params.email.trim();
  const cleanToken = normalizeSixDigitOtp(params.token);
  if (cleanToken.length !== 6) {
    throw new Error('يرجى إدخال رمز التحقق المكون من 6 أرقام كاملاً.');
  }

  const candidateTypes: Array<'email' | 'magiclink' | 'signup'> =
    params.otpType === 'signup'
      ? ['signup', 'email']
      : ['email', 'magiclink', 'signup'];

  let lastError: unknown = null;
  for (const verifyType of candidateTypes) {
    const { data, error } = await client.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: verifyType,
    });
    if (!error) {
      setRememberedOwnerEmail(cleanEmail);
      return data.session;
    }
    lastError = error;
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('rate limit') || msg.includes('too many requests')) {
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('رمز التحقق المكون من 6 أرقام غير صحيح.');
}

export async function resendOwnerEmailOtp(
  email: string,
  otpType: 'email' | 'signup' | 'recovery',
): Promise<void> {
  const client = assertSupabase();
  const cleanEmail = email.trim();
  if (otpType === 'signup') {
    const { error } = await client.auth.resend({ type: 'signup', email: cleanEmail });
    if (error) throw error;
    return;
  }
  if (otpType === 'recovery') {
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail);
    if (error) throw error;
    return;
  }
  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: { shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function recoverOwnerPassword(email: string): Promise<void> {
  const client = assertSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

/**
 * Complete Password Recovery entirely inside the app using a 6-digit recovery OTP
 * (`verifyOtp({ type: 'recovery' })`) + `updateUser({ password })` — no external reset link needed.
 */
export async function completeOwnerPasswordRecovery(params: {
  email: string;
  token: string;
  newPassword: string;
}): Promise<Session | null> {
  const client = assertSupabase();
  const cleanEmail = params.email.trim();
  const cleanToken = normalizeSixDigitOtp(params.token);
  if (cleanToken.length !== 6) {
    throw new Error('يرجى إدخال رمز الاستعادة المكون من 6 أرقام كاملاً.');
  }
  if (params.newPassword.length < 6) {
    throw new Error('كلمة المرور الجديدة يجب أن تتكون من 6 أحرف على الأقل.');
  }

  setAuthChallengeInProgress(true);
  try {
    const { data, error: verifyErr } = await client.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'recovery',
    });
    if (verifyErr) throw verifyErr;

    const { error: updateErr } = await client.auth.updateUser({
      password: params.newPassword,
    });
    if (updateErr) throw updateErr;

    setRememberedOwnerEmail(cleanEmail);
    return data.session;
  } finally {
    setAuthChallengeInProgress(false);
  }
}

export function getGoogleOAuthRedirectUrl(): string {
  const configured = readViteEnv(() => import.meta.env.VITE_OAUTH_REDIRECT_URL);
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(configured)) {
    return configured;
  }
  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      const port = window.location.port || '3000';
      return `http://localhost:${port}/auth/callback`;
    }
    return `${window.location.origin.replace(/\/$/, '')}/auth/callback`;
  }
  return 'http://localhost:3000/auth/callback';
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export type GoogleOAuthStartResult =
  | { mode: 'redirect'; url: string; redirectTo: string }
  | { mode: 'popup_completed'; session: Session; redirectTo: string }
  | { mode: 'popup_cancelled'; redirectTo: string }
  | { mode: 'popup_blocked'; url: string; redirectTo: string };

export async function startGoogleOAuthLogin(): Promise<GoogleOAuthStartResult> {
  const client = assertSupabase();
  setStoredEmployeeSession(null);
  const redirectTo = getGoogleOAuthRedirectUrl();
  const inIframe = isEmbeddedIframe();

  // Inside an embedded iframe (such as AI Studio Preview), navigating the iframe itself
  // to accounts.google.com triggers Google Error 403 (X-Frame-Options: DENY / iframe block).
  // Open a top-level popup synchronously on click, then exchange the returned callback in the opener.
  let popup: Window | null = null;
  if (inIframe && typeof window !== 'undefined') {
    popup = window.open(
      'about:blank',
      'manager_google_oauth',
      'width=540,height=700,resizable=yes,scrollbars=yes',
    );
  }

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: inIframe,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    if (popup && !popup.closed) popup.close();
    throw error;
  }
  if (!data?.url) {
    if (popup && !popup.closed) popup.close();
    throw new Error('تعذر إنشاء رابط تسجيل الدخول عبر Google.');
  }

  if (!inIframe) {
    return { mode: 'redirect', url: data.url, redirectTo };
  }

  if (!popup || popup.closed) {
    return { mode: 'popup_blocked', url: data.url, redirectTo };
  }

  popup.location.href = data.url;

  return await new Promise<GoogleOAuthStartResult>((resolve, reject) => {
    let settled = false;
    let pollTimer = 0;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      if (pollTimer) window.clearInterval(pollTimer);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as
        | { type?: string; search?: string; hash?: string }
        | null
        | undefined;
      if (!payload || payload.type !== 'MANAGER_GOOGLE_OAUTH_CALLBACK') return;

      settled = true;
      cleanup();
      try {
        if (!popup?.closed) popup?.close();
      } catch {
        // ignore COOP close errors
      }

      void completeGoogleOAuthFromParams(payload.search || '', payload.hash || '')
        .then((session) => resolve({ mode: 'popup_completed', session, redirectTo }))
        .catch((err) => reject(err));
    };

    window.addEventListener('message', onMessage);

    pollTimer = window.setInterval(() => {
      if (settled) return;
      if (popup && popup.closed) {
        settled = true;
        cleanup();
        resolve({ mode: 'popup_cancelled', redirectTo });
      }
    }, 350);
  });
}

let pendingOAuthCallbackPromise: Promise<Session> | null = null;

export async function completeGoogleOAuthFromParams(
  search: string,
  hash: string,
): Promise<Session> {
  if (pendingOAuthCallbackPromise) {
    return pendingOAuthCallbackPromise;
  }

  pendingOAuthCallbackPromise = (async () => {
    const client = assertSupabase();
    if (typeof window === 'undefined') {
      throw new Error('لا يمكن معالجة عودة المصادقة خارج المتصفح.');
    }

    const searchParams = new URLSearchParams(search);
    const hashParams = new URLSearchParams(hash.replace(/^#/, ''));

    const oauthError =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');
    if (oauthError) {
      throw new Error(decodeURIComponent(oauthError.replace(/\+/g, ' ')));
    }

    const { data: existingData } = await client.auth.getSession();
    if (existingData.session) {
      setStoredEmployeeSession(null);
      setRememberedOwnerEmail(existingData.session.user?.email || '');
      return existingData.session;
    }

    const authCode = searchParams.get('code');
    if (authCode) {
      const { data, error } = await client.auth.exchangeCodeForSession(authCode);
      if (error) throw error;
      if (!data.session) {
        throw new Error('تعذر إنشاء جلسة بعد التحقق من رمز Google.');
      }
      setStoredEmployeeSession(null);
      setRememberedOwnerEmail(data.session.user?.email || '');
      if (window.location.pathname.replace(/\/+$/, '') === '/auth/callback') {
        window.history.replaceState(null, '', '/auth/callback');
      }
      return data.session;
    }

    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      const { data, error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) throw error;
      if (!data.session) {
        throw new Error('تعذر تفعيل جلسة الدخول من Google.');
      }
      setStoredEmployeeSession(null);
      setRememberedOwnerEmail(data.session.user?.email || '');
      if (window.location.pathname.replace(/\/+$/, '') === '/auth/callback') {
        window.history.replaceState(null, '', '/auth/callback');
      }
      return data.session;
    }

    throw new Error('لم يتم العثور على رمز مصادقة صالح في رابط العودة من Google.');
  })();

  try {
    return await pendingOAuthCallbackPromise;
  } finally {
    pendingOAuthCallbackPromise = null;
  }
}

/**
 * Resolves the `/auth/callback` redirect from Google + Supabase OAuth (supports PKCE `?code=`
 * and implicit `#access_token=` fragments) and persists the owner session cleanly.
 */
export async function completeGoogleOAuthCallback(): Promise<Session> {
  if (typeof window === 'undefined') {
    throw new Error('لا يمكن معالجة عودة المصادقة خارج المتصفح.');
  }
  return completeGoogleOAuthFromParams(window.location.search, window.location.hash);
}

/**
 * Dispatch email notification to Store Owner via server route (if mail service is configured).
 */
async function triggerOwnerEmailNotification(requestId: string, orgId: string): Promise<'email' | 'in_app_realtime'> {
  if (!requestId || !orgId) return 'in_app_realtime';
  try {
    const base = getApiBaseUrl();
    const res = await fetch(`${base}/api/employee-auth/notify-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, orgId }),
    });
    if (res.ok) {
      const payload = (await res.json()) as { delivery?: string };
      return payload.delivery === 'email' ? 'email' : 'in_app_realtime';
    }
  } catch {
    // Graceful fallback to live Realtime owner dashboard notifications
  }
  return 'in_app_realtime';
}

/**
 * Employee Login Step 1: Request 6-digit login code delivered to Store Owner.
 */
export async function requestEmployeeAccessCode(
  email: string,
  employmentCode: string,
): Promise<{
  requestId: string;
  orgId: string;
  orgName: string;
  employeeName: string;
  expiresAt: string;
  delivery: 'email' | 'in_app_realtime';
}> {
  const client = assertSupabase();
  const { data, error } = await client.rpc('request_employee_access_code', {
    p_email: email.trim(),
    p_employment_code: employmentCode.trim(),
  });
  if (error) throw error;
  const res = data as {
    ok?: boolean;
    error?: string;
    requestId?: string;
    orgId?: string;
    orgName?: string;
    employeeName?: string;
    expiresAt?: string;
  };
  if (!res?.ok) {
    throw new Error(res?.error || 'تعذر إرسال طلب الدخول لصاحب المتجر.');
  }
  const delivery = await triggerOwnerEmailNotification(res.requestId || '', res.orgId || '');
  return {
    requestId: res.requestId || '',
    orgId: res.orgId || '',
    orgName: res.orgName || '',
    employeeName: res.employeeName || '',
    expiresAt: res.expiresAt || '',
    delivery,
  };
}

/**
 * Unified Employee Login:
 * - If the employee has already verified their first login with the Owner, logs in directly with Email + First 6-Digit Code.
 * - Otherwise triggers first-time Owner 6-digit email approval challenge.
 */
export async function attemptEmployeeLogin(params: {
  email: string;
  employmentCode: string;
  deviceId?: string;
}): Promise<
  | { kind: 'logged_in'; session: ScopedEmployeeSession }
  | {
      kind: 'needs_owner_otp';
      info: {
        requestId: string;
        orgId: string;
        orgName: string;
        employeeName: string;
        expiresAt: string;
        delivery: 'email' | 'in_app_realtime';
      };
    }
> {
  const client = assertSupabase();
  const cleanEmail = params.email.trim();
  const cleanCode = params.employmentCode.trim();

  const { data, error } = await client.rpc('login_employee_with_saved_code', {
    p_email: cleanEmail,
    p_employment_code: cleanCode,
    p_device_id: params.deviceId ?? null,
  });

  if (!error && data) {
    const res = data as {
      ok?: boolean;
      needsFirstTimeOtp?: boolean;
      error?: string;
      sessionToken?: string;
      orgId?: string;
      orgName?: string;
      employee?: ScopedEmployeeSession['employee'];
      expiresAt?: string;
    };

    if (res.ok && res.sessionToken && res.employee && res.orgId) {
      const session: ScopedEmployeeSession = {
        sessionToken: res.sessionToken,
        orgId: res.orgId,
        orgName: res.orgName || '',
        employee: res.employee,
        expiresAt: res.expiresAt || new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
      };
      setStoredEmployeeSession(session);
      setSavedEmployeeLoginHint({
        email: cleanEmail,
        employmentCode: cleanCode,
        employeeName: res.employee.name,
        orgName: res.orgName || '',
        firstLoginVerified: true,
      });
      return { kind: 'logged_in', session };
    }

    if (!res.needsFirstTimeOtp && res.error) {
      throw new Error(res.error);
    }
  }

  const info = await requestEmployeeAccessCode(cleanEmail, cleanCode);
  return { kind: 'needs_owner_otp', info };
}

/**
 * Employee Login Step 2: Verify the 6-digit code provided by the Store Owner (first-time approval).
 */
export async function verifyEmployeeAccessCode(params: {
  email: string;
  employmentCode: string;
  code: string;
  deviceId?: string;
}): Promise<ScopedEmployeeSession> {
  const client = assertSupabase();
  const cleanEmail = params.email.trim();
  const cleanEmploymentCode = params.employmentCode.trim();
  const { data, error } = await client.rpc('verify_employee_access_code', {
    p_email: cleanEmail,
    p_employment_code: cleanEmploymentCode,
    p_code: params.code.trim(),
    p_device_id: params.deviceId ?? null,
  });
  if (error) throw error;
  const res = data as {
    ok?: boolean;
    error?: string;
    sessionToken?: string;
    orgId?: string;
    orgName?: string;
    employee?: ScopedEmployeeSession['employee'];
    expiresAt?: string;
  };
  if (!res?.ok || !res.sessionToken || !res.employee || !res.orgId) {
    throw new Error(res?.error || 'كود الموافقة غير صحيح أو انتهت صلاحيته.');
  }
  const session: ScopedEmployeeSession = {
    sessionToken: res.sessionToken,
    orgId: res.orgId,
    orgName: res.orgName || '',
    employee: {
      ...res.employee,
      firstLoginVerified: true,
    },
    expiresAt: res.expiresAt || new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
  };
  setStoredEmployeeSession(session);
  setSavedEmployeeLoginHint({
    email: cleanEmail,
    employmentCode: cleanEmploymentCode,
    employeeName: res.employee.name,
    orgName: res.orgName || '',
    firstLoginVerified: true,
  });
  return session;
}

export async function logOut(): Promise<void> {
  setStoredEmployeeSession(null);
  if (supabase) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}
