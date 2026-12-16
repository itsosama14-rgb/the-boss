import { authFetch, isStandaloneApkRuntime } from '../lib/supabase';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPinWebCrypto(pin: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const clean = pin.trim();
  if (!/^\d{4,8}$/.test(clean)) {
    throw new Error('يجب أن يتكون رمز PIN من 4 إلى 8 أرقام فقط.');
  }
  const saltBytes = existingSalt
    ? null
    : crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSalt || bytesToHex(saltBytes!);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(clean),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return {
    hash: `pbkdf2$${bytesToHex(new Uint8Array(bits))}`,
    salt,
  };
}

/**
 * Hashes an employee PIN using the backend scrypt endpoint on Web,
 * with automatic WebCrypto PBKDF2 fallback for standalone Capacitor APK / offline mode.
 */
export async function hashPinSafe(pin: string): Promise<{ hash: string; salt: string }> {
  if (!isStandaloneApkRuntime()) {
    try {
      const res = await authFetch('/api/pin/hash', {
        method: 'POST',
        body: JSON.stringify({ pin: pin.trim() }),
      });
      if (res.ok) {
        const data = (await res.json()) as { hash?: string; salt?: string };
        if (data.hash && data.salt) {
          return { hash: data.hash, salt: data.salt };
        }
      }
    } catch {
      // Fallback gracefully when running offline or without Node backend
    }
  }
  return hashPinWebCrypto(pin);
}

/**
 * Verifies an employee PIN via backend API or local PBKDF2 fallback when running offline/APK.
 */
export async function verifyPinSafe(input: {
  employeeId: string;
  pin: string;
  pinHash: string;
  pinSalt: string;
  failedAttempts: number;
  lockedUntil?: string | null;
  isActive: boolean;
}): Promise<{
  ok: boolean;
  errorAr?: string;
  nextFailedAttempts: number;
  nextLockedUntil: string | null;
}> {
  if (!input.pinHash.startsWith('pbkdf2$') && !isStandaloneApkRuntime()) {
    const res = await authFetch('/api/pin/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return (await res.json()) as {
      ok: boolean;
      errorAr?: string;
      nextFailedAttempts: number;
      nextLockedUntil: string | null;
    };
  }

  if (!input.isActive) {
    return {
      ok: false,
      errorAr: 'تم تعطيل بيانات دخول هذا الموظف من قبل الإدارة.',
      nextFailedAttempts: input.failedAttempts,
      nextLockedUntil: input.lockedUntil ?? null,
    };
  }

  if (input.lockedUntil && Date.parse(input.lockedUntil) > Date.now()) {
    const minutesLeft = Math.max(1, Math.ceil((Date.parse(input.lockedUntil) - Date.now()) / 60000));
    return {
      ok: false,
      errorAr: `تم قفل الحساب مؤقتاً بسبب محاولات خاطئة متكررة. حاول بعد ${minutesLeft} دقيقة.`,
      nextFailedAttempts: input.failedAttempts,
      nextLockedUntil: input.lockedUntil,
    };
  }

  if (input.pinHash.startsWith('pbkdf2$')) {
    const clean = input.pin.trim();
    if (/^\d{4,8}$/.test(clean)) {
      const computed = await hashPinWebCrypto(clean, input.pinSalt);
      if (computed.hash === input.pinHash) {
        return { ok: true, nextFailedAttempts: 0, nextLockedUntil: null };
      }
    }
  } else {
    const res = await authFetch('/api/pin/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.ok || res.status === 401 || res.status === 403 || res.status === 429) {
      return (await res.json()) as {
        ok: boolean;
        errorAr?: string;
        nextFailedAttempts: number;
        nextLockedUntil: string | null;
      };
    }
  }

  const nextAttempts = input.failedAttempts + 1;
  const locked = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
  return {
    ok: false,
    errorAr: locked
      ? 'تم تجاوز الحد الأقصى للمحاولات الخاطئة وقفل الحساب لمدة 15 دقيقة.'
      : `رمز PIN غير صحيح. المحاولات المتبقية: ${Math.max(0, 5 - nextAttempts)}.`,
    nextFailedAttempts: nextAttempts,
    nextLockedUntil: locked,
  };
}
