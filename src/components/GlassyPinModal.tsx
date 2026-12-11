import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { authFetch } from '../lib/firebase';
import { logAuditEvent, saveOrgDoc } from '../services/firestoreService';
import type { EmployeeProfile } from '../types/manager';
import { MotionModal } from './MotionPrimitives';

interface GlassyPinVerificationProps {
  orgId: string;
  actorUid: string;
  actorName: string;
  employees: EmployeeProfile[];
  activeCashier: EmployeeProfile | null;
  inline?: boolean;
  onSuccess: (employee: EmployeeProfile) => void;
  onReload: () => Promise<void>;
  onClose?: () => void;
}

type VerifyVisualState = 'input' | 'verifying' | 'error' | 'verified';

export const GlassyPinVerification: React.FC<GlassyPinVerificationProps> = ({
  orgId,
  actorUid,
  actorName,
  employees,
  activeCashier,
  inline = false,
  onSuccess,
  onReload,
  onClose,
}) => {
  const activeEmployees = employees.filter((e) => e.isActive);
  const [selectedEmpId, setSelectedEmpId] = useState(
    activeCashier?.id || activeEmployees[0]?.id || employees[0]?.id || '',
  );
  const [boxCount, setBoxCount] = useState<4 | 6 | 8>(4);
  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [visualState, setVisualState] = useState<VerifyVisualState>('input');
  const [errorMsg, setErrorMsg] = useState('');
  const [verifiedEmp, setVerifiedEmp] = useState<EmployeeProfile | null>(null);
  const [shakeNonce, setShakeNonce] = useState(0);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    setDigits(Array.from({ length: boxCount }, () => ''));
    setErrorMsg('');
    if (visualState !== 'verified') setVisualState('input');
  }, [boxCount]);

  useEffect(() => {
    if (!selectedEmpId && activeEmployees[0]?.id) {
      setSelectedEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, selectedEmpId]);

  const pinCode = digits.join('');
  const currentEmp = employees.find((e) => e.id === selectedEmpId) || activeEmployees[0];

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => prev.map((d, i) => (i === idx ? '' : d)));
      return;
    }
    if (clean.length > 1) {
      // Handle paste or autofill into boxes
      const chars = clean.slice(0, boxCount).split('');
      setDigits((prev) => prev.map((_, i) => chars[i] ?? ''));
      const nextIdx = Math.min(boxCount - 1, chars.length - 1);
      inputRefs.current[nextIdx]?.focus();
      return;
    }
    setDigits((prev) => prev.map((d, i) => (i === idx ? clean : d)));
    if (idx < boxCount - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx < boxCount - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const triggerVerify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');

    if (!currentEmp) {
      setErrorMsg('يرجى اختيار الموظف أولاً.');
      setVisualState('error');
      setShakeNonce((n) => n + 1);
      return;
    }
    if (!currentEmp.pinHash || !currentEmp.pinSalt) {
      setErrorMsg('لم يتم تعيين رمز PIN لهذا الموظف بعد.');
      setVisualState('error');
      setShakeNonce((n) => n + 1);
      return;
    }
    if (pinCode.length < 4) {
      setErrorMsg('يرجى إدخال رمز PIN كاملاً (4 أرقام على الأقل).');
      setVisualState('error');
      setShakeNonce((n) => n + 1);
      return;
    }

    setVisualState('verifying');
    try {
      const res = await authFetch('/api/pin/verify', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: currentEmp.id,
          pin: pinCode,
          pinHash: currentEmp.pinHash,
          pinSalt: currentEmp.pinSalt,
          failedAttempts: currentEmp.failedPinAttempts,
          lockedUntil: currentEmp.lockedUntil,
          isActive: currentEmp.isActive,
        }),
      });
      const result = (await res.json()) as {
        ok: boolean;
        errorAr?: string;
        nextFailedAttempts: number;
        nextLockedUntil: string | null;
      };

      await saveOrgDoc(
        orgId,
        'employees',
        {
          ...currentEmp,
          failedPinAttempts: result.nextFailedAttempts,
          lockedUntil: result.nextLockedUntil,
        },
        false,
      );

      if (!result.ok) {
        await onReload();
        setErrorMsg(result.errorAr || 'رمز PIN غير صحيح.');
        setVisualState('error');
        setShakeNonce((n) => n + 1);
        setDigits(Array.from({ length: boxCount }, () => ''));
        inputRefs.current[0]?.focus();
        return;
      }

      await logAuditEvent({
        orgId,
        actorUid,
        actorName,
        action: 'تفعيل جلسة موظف بالرمز السري',
        entityType: 'employee',
        entityId: currentEmp.id,
        details: `تم التحقق من رمز PIN للموظف ${currentEmp.name}.`,
      });
      await onReload();

      setVerifiedEmp(currentEmp);
      setVisualState('verified');
      onSuccess(currentEmp);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التحقق من رمز PIN.');
      setVisualState('error');
      setShakeNonce((n) => n + 1);
    }
  };

  const resetCard = () => {
    setVerifiedEmp(null);
    setDigits(Array.from({ length: boxCount }, () => ''));
    setErrorMsg('');
    setVisualState('input');
  };

  return (
    <motion.div
      key={shakeNonce}
      animate={
        visualState === 'error'
          ? { x: [0, -10, 10, -7, 7, 0] }
          : { x: 0 }
      }
      transition={{ duration: 0.36 }}
      className={`glassy-otp-card rounded-3xl p-6 sm:p-7 relative overflow-hidden ${
        inline ? 'w-full max-w-md' : 'w-full max-w-md mx-auto'
      }`}
    >
      {/* Close Button for Modal */}
      {onClose && (
        <button
          type="button"
          aria-label="إغلاق نافذة رمز PIN"
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full border border-slate-200/80 dark:border-white/15 hover:bg-white/60 dark:hover:bg-white/10 transition"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <AnimatePresence mode="wait">
        {visualState === 'verified' && verifiedEmp ? (
          <motion.div
            key="verified-stage"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.24 }}
            className="text-center space-y-5 py-2"
          >
            <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon-active text-white flex items-center justify-center shadow-[0_0_32px_rgba(28,168,138,0.55)]">
              <CheckCircle2 className="w-9 h-9 relative z-10" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold">تم التحقق بنجاح</h3>
              <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                تم تفعيل جلسة العمل للموظف وصلاحياته بنجاح.
              </p>
            </div>

            <div className="space-y-2.5 text-right">
              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/60 dark:bg-[#0F3D36]/55 border border-emerald-900/12 dark:border-[#7FE0C7]/15">
                <div>
                  <p className="text-xs font-semibold">{verifiedEmp.name}</p>
                  <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                    الدور النشط · {verifiedEmp.permissions.length} صلاحية
                  </p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-[#1CA88A] shrink-0" />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/60 dark:bg-[#0F3D36]/55 border border-emerald-900/12 dark:border-[#7FE0C7]/15">
                <div>
                  <p className="text-xs font-semibold">الجهاز موثوق ومُشفّر</p>
                  <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                    تم التحقق عبر scrypt + تسجيل العملية في التدقيق
                  </p>
                </div>
                <ShieldCheck className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7] shrink-0" />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {onClose ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:brightness-110 transition flex items-center justify-center gap-2"
                >
                  متابعة
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resetCard}
                  className="flex-1 py-2.5 px-4 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-sm font-semibold hover:bg-white/10 transition"
                >
                  تبديل موظف آخر
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.form
            key="input-stage"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onSubmit={triggerVerify}
            className="space-y-5"
          >
            {/* Top iOS Glass Icon Halo */}
            <div className="text-center space-y-2">
              <div className="mx-auto w-14 h-14 rounded-2xl ios-glass-icon flex items-center justify-center">
                <KeyRound className="w-6 h-6 text-[#0F6B5B] dark:text-[#7FE0C7] relative z-10" />
              </div>
              <h3 className="text-lg font-bold">دخول الموظف السريع (PIN)</h3>
              <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                اختر الموظف وأدخل الرمز السري لتفعيل صلاحياته في نقطة البيع
              </p>
            </div>

            {/* Employee Selector */}
            <div className="space-y-1.5">
              <label htmlFor="glassy-pin-emp" className="block text-xs font-medium">
                الموظف
              </label>
              <select
                id="glassy-pin-emp"
                value={selectedEmpId}
                onChange={(e) => {
                  setSelectedEmpId(e.target.value);
                  setErrorMsg('');
                  setVisualState('input');
                }}
                className="w-full rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/75 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
              >
                {employees.length === 0 ? (
                  <option value="">لا يوجد موظفون مضافون</option>
                ) : (
                  employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} {!e.isActive ? '(معطّل)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* PIN Length Selector */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-[#B8D6CD]">طول رمز PIN:</span>
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-emerald-950/10 dark:bg-white/[0.06]">
                {([4, 6, 8] as const).map((len) => (
                  <button
                    key={len}
                    type="button"
                    onClick={() => setBoxCount(len)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold transition ${
                      boxCount === len
                        ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white'
                        : 'text-slate-600 dark:text-[#B8D6CD]'
                    }`}
                  >
                    {len}
                  </button>
                ))}
              </div>
            </div>

            {/* Segmented Glassy Digit Boxes (LTR digit order for standard PIN reading) */}
            <div dir="ltr" className="flex items-center justify-center gap-2">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="password"
                  inputMode="numeric"
                  maxLength={boxCount}
                  aria-label={`الخانة رقم ${idx + 1} من رمز PIN`}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className={`w-11 h-13 sm:w-12 sm:h-14 rounded-2xl text-center text-lg font-mono-tabular font-bold border transition focus:outline-none ${
                    visualState === 'error'
                      ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-300 ring-2 ring-red-500/30'
                      : digit
                        ? 'border-[#1CA88A] bg-white/85 dark:bg-[#0F3D36]/90 shadow-[0_0_16px_rgba(28,168,138,0.28)]'
                        : 'border-emerald-900/15 dark:border-[#7FE0C7]/25 bg-white/55 dark:bg-white/[0.06] focus:border-[#1CA88A] focus:ring-2 focus:ring-[#1CA88A]/40'
                  }`}
                />
              ))}
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs text-center text-red-600 dark:text-red-400 font-medium bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2"
              >
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={visualState === 'verifying' || employees.length === 0}
              className="w-full py-3 rounded-2xl bg-gradient-to-l from-[#0F6B5B] via-[#178F75] to-[#1CA88A] text-white text-sm font-semibold shadow-lg hover:brightness-110 transition disabled:opacity-60"
            >
              {visualState === 'verifying' ? 'جارٍ التحقق من الرمز...' : 'التحقق وتفعيل الجلسة'}
            </button>
          </motion.form>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

interface GlassyPinModalProps extends GlassyPinVerificationProps {
  isOpen: boolean;
}

export const GlassyPinModal: React.FC<GlassyPinModalProps> = ({ isOpen, onClose, ...props }) => {
  return (
    <MotionModal
      isOpen={isOpen}
      onClose={onClose}
      backdropClassName="bg-[#0B1D17]/70 backdrop-blur-sm"
      ariaLabel="التحقق من رمز الموظف PIN"
    >
      <GlassyPinVerification {...props} onClose={onClose} />
    </MotionModal>
  );
};
