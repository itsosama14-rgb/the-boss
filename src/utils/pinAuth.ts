import crypto from 'node:crypto';

export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export interface PinVerificationInput {
  pin: string;
  pinHash: string;
  pinSalt: string;
  failedAttempts: number;
  lockedUntil?: string | null;
  isActive: boolean;
  nowMs?: number;
}

export interface PinVerificationResult {
  ok: boolean;
  errorAr?: string;
  nextFailedAttempts: number;
  nextLockedUntil: string | null;
  statusCode: number;
}

export function hashEmployeePin(pin: string, existingSalt?: string): { hash: string; salt: string } {
  const clean = pin.trim();
  if (!/^\d{4,8}$/.test(clean)) {
    throw new Error('يجب أن يتكون رمز PIN من 4 إلى 8 أرقام فقط.');
  }
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return { hash: derived, salt };
}

export function verifyEmployeePin(input: PinVerificationInput): PinVerificationResult {
  const now = input.nowMs ?? Date.now();

  if (!input.isActive) {
    return {
      ok: false,
      errorAr: 'تم تعطيل بيانات دخول هذا الموظف من قبل الإدارة.',
      nextFailedAttempts: input.failedAttempts,
      nextLockedUntil: input.lockedUntil ?? null,
      statusCode: 403,
    };
  }

  if (input.lockedUntil) {
    const lockTime = Date.parse(input.lockedUntil);
    if (!Number.isNaN(lockTime) && lockTime > now) {
      const minutesLeft = Math.max(1, Math.ceil((lockTime - now) / 60000));
      return {
        ok: false,
        errorAr: `تم قفل الحساب مؤقتاً بسبب محاولات خاطئة متكررة. حاول بعد ${minutesLeft} دقيقة.`,
        nextFailedAttempts: input.failedAttempts,
        nextLockedUntil: input.lockedUntil,
        statusCode: 429,
      };
    }
  }

  const clean = input.pin.trim();
  if (!/^\d{4,8}$/.test(clean) || !input.pinHash || !input.pinSalt) {
    const nextAttempts = input.failedAttempts + 1;
    const locked = nextAttempts >= PIN_MAX_ATTEMPTS ? new Date(now + PIN_LOCKOUT_MS).toISOString() : null;
    return {
      ok: false,
      errorAr: locked
        ? 'تم تجاوز الحد الأقصى للمحاولات الخاطئة وقفل الحساب لمدة 15 دقيقة.'
        : 'رمز PIN غير صحيح.',
      nextFailedAttempts: nextAttempts,
      nextLockedUntil: locked,
      statusCode: locked ? 429 : 401,
    };
  }

  const expected = Buffer.from(input.pinHash, 'hex');
  const actual = crypto.scryptSync(clean, input.pinSalt, 32);
  const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!match) {
    const nextAttempts = input.failedAttempts + 1;
    const locked = nextAttempts >= PIN_MAX_ATTEMPTS ? new Date(now + PIN_LOCKOUT_MS).toISOString() : null;
    return {
      ok: false,
      errorAr: locked
        ? 'تم تجاوز الحد الأقصى للمحاولات الخاطئة وقفل الحساب لمدة 15 دقيقة.'
        : `رمز PIN غير صحيح. المحاولات المتبقية: ${Math.max(0, PIN_MAX_ATTEMPTS - nextAttempts)}.`,
      nextFailedAttempts: nextAttempts,
      nextLockedUntil: locked,
      statusCode: locked ? 429 : 401,
    };
  }

  return {
    ok: true,
    nextFailedAttempts: 0,
    nextLockedUntil: null,
    statusCode: 200,
  };
}
