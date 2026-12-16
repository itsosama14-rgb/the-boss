import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  UserCheck,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  attemptEmployeeLogin,
  completeOwnerPasswordRecovery,
  getRememberedOwnerEmail,
  getSavedEmployeeLoginHint,
  isSupabaseConfigured,
  recoverOwnerPassword,
  requestEmployeeAccessCode,
  resendOwnerEmailOtp,
  setSavedEmployeeLoginHint,
  startGoogleOAuthLogin,
  startOwnerDirectEmailOtp,
  startOwnerLoginWithEmailOtp,
  startOwnerRegisterWithOtp,
  translateSupabaseErrorAr,
  verifyEmployeeAccessCode,
  verifyOwnerEmailOtp,
} from '../lib/supabase';
import { isValidSixDigitEmploymentCode } from '../utils/urlValidation';
import type { AppLang, ScopedEmployeeSession, ThemeMode } from '../types/manager';
import { SECTION_ICON_COLORS, UTILITY_ICON_COLORS } from '../utils/iconColors';
import {
  buildErrorShakeAnimation,
  buildSuccessConfirmVariants,
  MOTION_EASE,
} from '../utils/motionPresets';
import { ManagerLogo } from './ManagerLogo';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

type AuthScreenMode =
  | 'splash'
  | 'owner_login'
  | 'owner_register'
  | 'owner_otp'
  | 'employee_login'
  | 'employee_otp'
  | 'recovery'
  | 'recovery_otp';

interface AuthViewProps {
  theme: ThemeMode;
  lang: AppLang;
  deviceId?: string;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLang: (l: AppLang) => void;
  onOwnerAuthenticated: () => Promise<void>;
  onEmployeeAuthenticated: (session: ScopedEmployeeSession) => Promise<void>;
}

const SIX_DIGITS_EMPTY = ['', '', '', '', '', ''];

const GoogleBrandMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthView: React.FC<AuthViewProps> = ({
  theme,
  lang,
  deviceId,
  onChangeTheme,
  onChangeLang,
  onOwnerAuthenticated,
  onEmployeeAuthenticated,
}) => {
  const savedEmployeeHint = getSavedEmployeeLoginHint();
  const [mode, setMode] = useState<AuthScreenMode>('splash');
  const [email, setEmail] = useState(() => getRememberedOwnerEmail());
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpType, setOtpType] = useState<'email' | 'signup'>('email');

  // Employee login fields (persisted email + saved first 6-digit employment code after initial verification)
  const [empEmail, setEmpEmail] = useState(() => savedEmployeeHint?.email || '');
  const [employmentCode, setEmploymentCode] = useState(() => savedEmployeeHint?.employmentCode || '');
  const [hasSavedEmployeeHint, setHasSavedEmployeeHint] = useState(() => Boolean(savedEmployeeHint?.firstLoginVerified));
  const [requestedOrgName, setRequestedOrgName] = useState('');
  const [requestedEmployeeName, setRequestedEmployeeName] = useState('');

  // Shared 6-digit verification state
  const [otpDigits, setOtpDigits] = useState<string[]>(SIX_DIGITS_EMPTY);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [blockedOAuthUrl, setBlockedOAuthUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmedState, setConfirmedState] = useState(false);
  const [shakeNonce, setShakeNonce] = useState(0);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const reduced = Boolean(useReducedMotion());
  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const triggerError = (msg: string) => {
    setSuccessMsg('');
    setErrorMsg(msg);
    setShakeNonce((n) => n + 1);
  };

  const switchMode = (nextMode: AuthScreenMode) => {
    setErrorMsg('');
    setSuccessMsg('');
    setBlockedOAuthUrl('');
    setConfirmedState(false);
    setNewPassword('');
    setOtpDigits(SIX_DIGITS_EMPTY);
    setMode(nextMode);
  };

  const handleOtpDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setOtpDigits((prev) => prev.map((d, i) => (i === idx ? '' : d)));
      return;
    }
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      setOtpDigits((prev) => prev.map((_, i) => chars[i] ?? ''));
      const focusIdx = Math.min(5, chars.length - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }
    setOtpDigits((prev) => prev.map((d, i) => (i === idx ? clean : d)));
    if (idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOwnerLoginStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!email.trim() || !password) {
      triggerError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setLoading(true);
    try {
      const res = await startOwnerLoginWithEmailOtp(email, password);
      setOtpType(res.otpType);
      setOtpDigits(SIX_DIGITS_EMPTY);
      setResendCooldown(45);
      setSuccessMsg(
        res.needsEmailConfirmation
          ? 'حسابك بانتظار التفعيل — تم إرسال رمز تحقق من 6 أرقام إلى بريدك الإلكتروني.'
          : 'تم التحقق من كلمة المرور وإرسال رمز من 6 أرقام إلى بريدك الإلكتروني.',
      );
      setMode('owner_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 120);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDirectEmailOtpStart = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!email.trim()) {
      triggerError('يرجى إدخال البريد الإلكتروني أولاً لإرسال رمز الدخول المكون من 6 أرقام.');
      return;
    }
    setLoading(true);
    try {
      const res = await startOwnerDirectEmailOtp(email);
      setOtpType(res.otpType);
      setOtpDigits(SIX_DIGITS_EMPTY);
      setResendCooldown(45);
      setSuccessMsg('تم إرسال رمز دخول سريع مكون من 6 أرقام إلى بريدك الإلكتروني.');
      setMode('owner_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 120);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBlockedOAuthUrl('');
    setGoogleLoading(true);
    try {
      const result = await startGoogleOAuthLogin();
      if (result.mode === 'popup_completed') {
        setSuccessMsg('تم تسجيل الدخول عبر Google بنجاح! جارٍ فتح مساحة العمل...');
        await onOwnerAuthenticated();
        return;
      }
      if (result.mode === 'popup_cancelled') {
        setGoogleLoading(false);
        return;
      }
      if (result.mode === 'popup_blocked') {
        if (/^https:\/\//i.test(result.url)) {
          setBlockedOAuthUrl(result.url);
        }
        triggerError('قام المتصفح بحظر النافذة المنبثقة. اضغط على الرابط أدناه لمتابعة الدخول عبر Google في نافذة جديدة.');
        setGoogleLoading(false);
      }
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
      setGoogleLoading(false);
    }
  };

  const handleOwnerRegisterStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!displayName.trim() || !email.trim() || password.length < 6) {
      triggerError('يرجى إدخال الاسم الكامل والبريد الإلكتروني وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    setLoading(true);
    try {
      const res = await startOwnerRegisterWithOtp(email, password, displayName);
      setOtpType(res.otpType);
      setOtpDigits(SIX_DIGITS_EMPTY);
      setResendCooldown(45);
      setSuccessMsg('تم إنشاء الحساب وإرسال رمز التحقق المكون من 6 أرقام إلى بريدك الإلكتروني.');
      setMode('owner_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 120);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOwnerOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = otpDigits.join('');
    if (token.length !== 6) {
      triggerError('يرجى إدخال رمز التحقق المكون من 6 أرقام كاملاً.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await verifyOwnerEmailOtp({ email, token, otpType });
      setConfirmedState(true);
      setSuccessMsg('تم تأكيد هويتك بنجاح! جارٍ فتح مساحة العمل...');
      window.setTimeout(() => {
        void onOwnerAuthenticated();
      }, reduced ? 50 : 480);
    } catch (err) {
      setOtpDigits(SIX_DIGITS_EMPTY);
      otpInputRefs.current[0]?.focus();
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendOwnerOtp = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    setErrorMsg('');
    try {
      await resendOwnerEmailOtp(email, otpType);
      setResendCooldown(45);
      setSuccessMsg('تمت إعادة إرسال الرمز المكون من 6 أرقام إلى بريدك الإلكتروني.');
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      triggerError('يرجى إدخال البريد الإلكتروني المسجل لاستعادة كلمة المرور.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await recoverOwnerPassword(email);
      setOtpDigits(SIX_DIGITS_EMPTY);
      setNewPassword('');
      setResendCooldown(45);
      setSuccessMsg('تم إرسال رمز استعادة من 6 أرقام إلى بريدك الإلكتروني.');
      setMode('recovery_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 120);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = otpDigits.join('');
    if (token.length !== 6) {
      triggerError('يرجى إدخال رمز الاستعادة المكون من 6 أرقام كاملاً.');
      return;
    }
    if (newPassword.length < 6) {
      triggerError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await completeOwnerPasswordRecovery({ email, token, newPassword });
      setConfirmedState(true);
      setSuccessMsg('تم التحقق من الرمز وتحديث كلمة المرور! جارٍ فتح مساحة العمل...');
      window.setTimeout(() => {
        void onOwnerAuthenticated();
      }, reduced ? 50 : 480);
    } catch (err) {
      setOtpDigits(SIX_DIGITS_EMPTY);
      otpInputRefs.current[0]?.focus();
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendRecoveryOtp = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    setErrorMsg('');
    try {
      await resendOwnerEmailOtp(email, 'recovery');
      setResendCooldown(45);
      setSuccessMsg('تمت إعادة إرسال رمز الاستعادة المكون من 6 أرقام إلى بريدك الإلكتروني.');
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestEmployeeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empEmail.trim() || !employmentCode.trim()) {
      triggerError('يرجى إدخال البريد الإلكتروني وكود التوظيف المكون من 6 أرقام.');
      return;
    }
    if (!isValidSixDigitEmploymentCode(employmentCode.trim())) {
      triggerError('كود التوظيف يجب أن يتكون من 6 أرقام فقط.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const result = await attemptEmployeeLogin({
        email: empEmail,
        employmentCode,
        deviceId,
      });

      if (result.kind === 'logged_in') {
        setHasSavedEmployeeHint(true);
        setRequestedOrgName(result.session.orgName);
        setRequestedEmployeeName(result.session.employee.name);
        setConfirmedState(true);
        setSuccessMsg(`أهلاً ${result.session.employee.name}! تم الدخول مباشرة بكود التوظيف الأول المحفوظ.`);
        setMode('employee_otp');
        window.setTimeout(() => {
          void onEmployeeAuthenticated(result.session);
        }, reduced ? 50 : 420);
        return;
      }

      const info = result.info;
      setRequestedOrgName(info.orgName);
      setRequestedEmployeeName(info.employeeName);
      setOtpDigits(SIX_DIGITS_EMPTY);
      setResendCooldown(30);
      setSuccessMsg(
        info.delivery === 'email'
          ? `تم إرسال كود الموافقة (6 أرقام) إلى بريد صاحب متجر "${info.orgName}" وإلى إشعارات التطبيق.`
          : `وصل كود الموافقة (6 أرقام) إلى إشعارات صاحب متجر "${info.orgName}". اطلب الكود وأدخله لإتمام أول دخول.`,
      );
      setMode('employee_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 120);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendEmployeeOtp = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const info = await requestEmployeeAccessCode(empEmail, employmentCode);
      setRequestedOrgName(info.orgName);
      setRequestedEmployeeName(info.employeeName);
      setResendCooldown(30);
      setSuccessMsg(`تم إرسال كود موافقة جديد (6 أرقام) إلى صاحب متجر "${info.orgName}".`);
    } catch (err) {
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmployeeOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length !== 6) {
      triggerError('يرجى إدخال كود الموافقة المكون من 6 أرقام الواصل لصاحب المتجر.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const session = await verifyEmployeeAccessCode({
        email: empEmail,
        employmentCode,
        code,
        deviceId,
      });
      setHasSavedEmployeeHint(true);
      setConfirmedState(true);
      setSuccessMsg(`أهلاً ${session.employee.name}! تم حفظ كود التوظيف الأول للدخول المباشر لاحقاً.`);
      window.setTimeout(() => {
        void onEmployeeAuthenticated(session);
      }, reduced ? 50 : 480);
    } catch (err) {
      setOtpDigits(SIX_DIGITS_EMPTY);
      otpInputRefs.current[0]?.focus();
      triggerError(translateSupabaseErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  // Screen 1: Short Sleek Intro Splash Screen with Official App Icon & "متابعة" CTA
  if (mode === 'splash') {
    return (
      <div className="min-h-screen flex flex-col ambient-workspace-bg text-slate-900 dark:text-white transition-colors">
        <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
          <ManagerLogo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 rounded-xl text-xs font-medium border border-emerald-900/15 dark:border-[#7FE0C7]/20 hover:bg-white/60 dark:hover:bg-[#0F6B5B]/25 transition whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}
            </button>
            <button
              type="button"
              aria-label="تبديل المظهر"
              onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
              className={`w-9 h-9 rounded-xl ios-glass-icon ${
                theme === 'dark'
                  ? '!bg-amber-400/16 !border-amber-400/35 text-amber-300'
                  : '!bg-purple-500/12 !border-purple-500/30 text-purple-700'
              } flex items-center justify-center hover:scale-105 transition`}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 relative z-10" />
              ) : (
                <Moon className="w-4 h-4 relative z-10" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-6">
          <motion.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduced ? 0.01 : 0.42, ease: MOTION_EASE }}
            className="w-full max-w-lg glassy-otp-card rounded-[32px] p-8 sm:p-10 text-center space-y-6"
          >
            <motion.div
              initial={reduced ? undefined : { scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: reduced ? 0.01 : 0.48, ease: MOTION_EASE }}
              className="mx-auto w-28 h-28 rounded-[28px] ios-glass-icon !bg-white/95 !border-white/75 p-2.5 flex items-center justify-center shadow-[0_22px_48px_-14px_rgba(15,107,91,0.48)]"
            >
              <img
                src="/assets/manager-emblem.png"
                alt="شعار نظام MANAGER"
                className="w-full h-full object-contain relative z-10 rounded-2xl"
              />
            </motion.div>

            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0B1D17] dark:text-white">
                MANAGER
              </h1>
              <p className="text-xs font-semibold tracking-[0.16em] text-[#0F6B5B] dark:text-[#7FE0C7] uppercase">
                STORE MANAGEMENT SYSTEM
              </p>
              <p className="text-sm text-slate-600 dark:text-[#B8D6CD] leading-relaxed pt-1">
                نظام متكامل لإدارة المتاجر والفروع، نقاط البيع، المخزون، والمحاسبة المتقدمة بسلاسة وأمان عبر السحابة والأندرويد.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1 text-[11px] font-semibold">
              <div className="glass-panel rounded-2xl p-3 flex flex-col items-center gap-2">
                <span className={`w-8 h-8 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.pos.glassTint} ${SECTION_ICON_COLORS.pos.iconText} flex items-center justify-center`}>
                  <TrendingUp className="w-4 h-4 relative z-10" />
                </span>
                <span>مبيعات وفروع</span>
              </div>
              <div className="glass-panel rounded-2xl p-3 flex flex-col items-center gap-2">
                <span className={`w-8 h-8 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center`}>
                  <ShieldCheck className="w-4 h-4 relative z-10" />
                </span>
                <span>تحقق ثنائي 6 أرقام</span>
              </div>
              <div className="glass-panel rounded-2xl p-3 flex flex-col items-center gap-2">
                <span className={`w-8 h-8 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.devices.glassTint} ${SECTION_ICON_COLORS.devices.iconText} flex items-center justify-center`}>
                  <WifiOff className="w-4 h-4 relative z-10" />
                </span>
                <span>جاهز للأندرويد</span>
              </div>
            </div>

            <MotionButton
              type="button"
              onClick={() => switchMode('owner_login')}
              className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-l from-[#0F6B5B] via-[#178F75] to-[#1CA88A] text-white text-base font-bold shadow-[0_14px_30px_-8px_rgba(28,168,138,0.55)] hover:brightness-110 transition flex items-center justify-center gap-2.5"
            >
              <span>متابعة</span>
              <ArrowLeft className="w-5 h-5" />
            </MotionButton>
          </motion.div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col ambient-workspace-bg text-slate-900 dark:text-white transition-colors">
      {/* Minimal Auth Bar */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => switchMode('splash')}
          className="text-right focus:outline-none"
          title="العودة للواجهة الافتتاحية"
        >
          <ManagerLogo />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-emerald-900/15 dark:border-[#7FE0C7]/20 hover:bg-white/60 dark:hover:bg-[#0F6B5B]/25 transition whitespace-nowrap shrink-0"
          >
            {lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}
          </button>
          <button
            type="button"
            aria-label="تبديل المظهر"
            onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
            className={`w-9 h-9 rounded-xl ios-glass-icon ${
              theme === 'dark'
                ? '!bg-amber-400/16 !border-amber-400/35 text-amber-300'
                : '!bg-purple-500/12 !border-purple-500/30 text-purple-700'
            } flex items-center justify-center hover:scale-105 transition`}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 relative z-10" />
            ) : (
              <Moon className="w-4 h-4 relative z-10" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Brand Summary Panel */}
          <section className="order-2 lg:order-1 lg:col-span-6 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.dashboard.glassTint} ${SECTION_ICON_COLORS.dashboard.iconText} flex items-center justify-center shrink-0`}>
                  <Building2 className="w-5 h-5 relative z-10" />
                </span>
                <p className="text-xs font-semibold text-[#0F6B5B] dark:text-[#7FE0C7]">
                  متصل بقاعدة بيانات Supabase السحابية
                </p>
              </div>
              <h2 className="text-2xl lg:text-3xl font-bold leading-snug text-balance">
                تحقق آمن بالبريد وكلمة المرور ورمز 6 أرقام للمدير والموظفين
              </h2>
              <p className="text-sm text-slate-600 dark:text-[#B8D6CD] leading-relaxed">
                أدر نقاط البيع، المخزون متعدد المستودعات، المحاسبة متعددة العملات، الموظفين
                والصلاحيات بسلاسة عالية على الويب والأندرويد APK دون نوافذ منبثقة.
              </p>
            </div>

            <MotionStaggerGrid forceAnimate className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15 text-sm">
              <MotionStaggerItem forceAnimate className="flex items-start gap-2.5">
                <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.stores.glassTint} ${SECTION_ICON_COLORS.stores.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <Building2 className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">متعدد المتاجر والفروع</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    عزل كامل للبيانات وصلاحيات دقيقة لكل فرع ومستودع.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem forceAnimate className="flex items-start gap-2.5">
                <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <UserCheck className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">بوابة خاصة للموظفين</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    دخول بالبريد وكود التوظيف وكود موافقة يصل لصاحب المتجر.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem forceAnimate className="flex items-start gap-2.5">
                <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.accounting.glassTint} ${SECTION_ICON_COLORS.accounting.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <TrendingUp className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">محاسبة وتكلفة فعلية</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    حساب الأرباح من COGS والمصروفات الفعلية والعملات التاريخية.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem forceAnimate className="flex items-start gap-2.5">
                <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.inventory.glassTint} ${SECTION_ICON_COLORS.inventory.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <Sparkles className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">حماية وتأكيد فوري</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    تشفير جلسات Supabase مع تحقق ثنائي عبر البريد الإلكتروني.
                  </p>
                </div>
              </MotionStaggerItem>
            </MotionStaggerGrid>
          </section>

          {/* Interactive Auth Card */}
          <motion.section
            key={`card-shake-${shakeNonce}`}
            animate={shakeNonce > 0 ? buildErrorShakeAnimation(reduced) : { x: 0 }}
            className="order-1 lg:order-2 lg:col-span-6 glassy-otp-card rounded-3xl p-6 sm:p-8 flex flex-col justify-center overflow-x-clip"
          >
            {/* Portal Selector Tabs: Owner vs Employee */}
            {mode !== 'owner_otp' && mode !== 'employee_otp' && mode !== 'recovery_otp' && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-emerald-950/8 dark:bg-[#0B1D17]/75 border border-emerald-900/12 dark:border-[#7FE0C7]/15 mb-5">
                <button
                  type="button"
                  onClick={() => switchMode('owner_login')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
                    mode === 'owner_login' || mode === 'owner_register' || mode === 'recovery'
                      ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#B8D6CD] hover:text-[#0B1D17] dark:hover:text-white'
                  }`}
                >
                  <span className={`w-6 h-6 rounded-lg ios-glass-icon ${SECTION_ICON_COLORS.dashboard.glassTint} ${SECTION_ICON_COLORS.dashboard.iconText} flex items-center justify-center shrink-0`}>
                    <Lock className="w-3.5 h-3.5 relative z-10" />
                  </span>
                  <span>دخول صاحب المتجر</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('employee_login')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
                    mode === 'employee_login'
                      ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#B8D6CD] hover:text-[#0B1D17] dark:hover:text-white'
                  }`}
                >
                  <span className={`w-6 h-6 rounded-lg ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
                    <UserCheck className="w-3.5 h-3.5 relative z-10" />
                  </span>
                  <span>دخول الموظفين</span>
                </button>
              </div>
            )}

            {!supabaseReady && (
              <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/12 p-3 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                بانتظار تفعيل <span className="font-mono-tabular font-bold">VITE_SUPABASE_ANON_KEY</span> في إعدادات البيئة للاتصال المباشر بمشروع Supabase (<span className="font-mono-tabular">vlwgmbkadivchriafsca</span>).
              </div>
            )}

            <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} className="mb-4 rounded-2xl px-4" />
            <AnimatedAlertBanner message={successMsg} tone="status" lang={lang} className="mb-4 rounded-2xl px-4" />

            {blockedOAuthUrl && (
              <div className="mb-4 rounded-2xl border border-[#1CA88A]/40 bg-[#1CA88A]/10 p-3 text-center">
                <a
                  href={blockedOAuthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setBlockedOAuthUrl('')}
                  className="inline-flex items-center justify-center gap-2 text-xs font-bold text-[#0F6B5B] dark:text-[#7FE0C7] underline"
                >
                  <GoogleBrandMark />
                  <span>فتح تسجيل الدخول عبر Google في نافذة مستقلة</span>
                </a>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={
                  reduced
                    ? { opacity: 1, transition: { duration: 0.01 } }
                    : { opacity: 1, y: 0, transition: { duration: 0.24, ease: MOTION_EASE } }
                }
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, transition: { duration: 0.14 } }}
              >
                {mode === 'owner_login' && (
                  <form onSubmit={handleOwnerLoginStart} className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.sales.glassTint} ${SECTION_ICON_COLORS.sales.iconText} flex items-center justify-center shrink-0`}>
                          <ShieldCheck className="w-5 h-5 relative z-10" />
                        </span>
                        <div>
                          <h2 className="text-lg font-bold">تسجيل دخول المدير</h2>
                          <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                            البريد + كلمة المرور + رمز تحقق من 6 أرقام
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchMode('owner_register')}
                        className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] font-semibold hover:underline"
                      >
                        حساب جديد
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="auth-email" className="block text-xs font-medium">
                        البريد الإلكتروني
                      </label>
                      <div className="relative">
                        <span className={`w-7 h-7 rounded-lg ios-glass-icon ${UTILITY_ICON_COLORS.search.glassTint} ${UTILITY_ICON_COLORS.search.iconText} flex items-center justify-center absolute top-1/2 -translate-y-1/2 right-2 pointer-events-none`}>
                          <Mail className="w-3.5 h-3.5 relative z-10" />
                        </span>
                        <input
                          id="auth-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@company.com"
                          className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-11 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="auth-password" className="block text-xs font-medium">
                        كلمة المرور
                      </label>
                      <div className="relative">
                        <span className={`w-7 h-7 rounded-lg ios-glass-icon ${UTILITY_ICON_COLORS.pin.glassTint} ${UTILITY_ICON_COLORS.pin.iconText} flex items-center justify-center absolute top-1/2 -translate-y-1/2 right-2 pointer-events-none`}>
                          <KeyRound className="w-3.5 h-3.5 relative z-10" />
                        </span>
                        <input
                          id="auth-password"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-11 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => switchMode('recovery')}
                        className="text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
                      >
                        نسيت كلمة المرور؟
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('employee_login')}
                        className="text-slate-600 dark:text-[#B8D6CD] hover:underline"
                      >
                        هل أنت موظف؟ ادخل من هنا
                      </button>
                    </div>

                    <MotionButton
                      type="submit"
                      disabled={loading || googleLoading || !supabaseReady}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition shadow-md disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      <span>{loading ? 'جارٍ التحقق وإرسال الرمز...' : 'متابعة وإرسال رمز التحقق (6 أرقام)'}</span>
                      <ArrowLeft className="w-4 h-4" />
                    </MotionButton>

                    <button
                      type="button"
                      disabled={loading || googleLoading || !supabaseReady}
                      onClick={handleDirectEmailOtpStart}
                      className="w-full py-2.5 px-4 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-xs font-semibold text-[#0F6B5B] dark:text-[#7FE0C7] hover:bg-white/40 dark:hover:bg-[#0F6B5B]/20 transition disabled:opacity-60"
                    >
                      الدخول السريع برمز البريد فقط (6 أرقام بدون كلمة مرور)
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-1 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                      <span className="px-3 text-[11px] text-slate-500 dark:text-[#B8D6CD]">أو</span>
                      <div className="flex-1 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                    </div>

                    <MotionButton
                      type="button"
                      disabled={loading || googleLoading || !supabaseReady}
                      onClick={handleGoogleSignIn}
                      className="w-full py-2.5 px-4 rounded-2xl border border-emerald-900/18 dark:border-[#7FE0C7]/25 bg-white/85 dark:bg-white/[0.08] text-slate-900 dark:text-white font-semibold text-sm hover:bg-white dark:hover:bg-white/[0.14] transition shadow-sm disabled:opacity-60 flex items-center justify-center gap-2.5"
                    >
                      <GoogleBrandMark />
                      <span>{googleLoading ? 'جارٍ التحويل إلى Google...' : 'المتابعة باستخدام Google'}</span>
                    </MotionButton>
                  </form>
                )}

                {mode === 'owner_register' && (
                  <form onSubmit={handleOwnerRegisterStart} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
                          <UserPlus className="w-5 h-5 relative z-10" />
                        </span>
                        <div>
                          <h2 className="text-lg font-bold">إنشاء حساب مدير جديد</h2>
                          <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                            سيتم إرسال رمز تحقق من 6 أرقام لتفعيل البريد
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchMode('owner_login')}
                        className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
                      >
                        لدي حساب بالفعل
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="reg-name" className="block text-xs font-medium">
                        الاسم الكامل للمدير
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثال: محمد العبدالله"
                        className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="reg-email" className="block text-xs font-medium">
                        البريد الإلكتروني
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@business.com"
                        className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="reg-pass" className="block text-xs font-medium">
                        كلمة المرور (6 أحرف فأكثر)
                      </label>
                      <input
                        id="reg-pass"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                      />
                    </div>

                    <MotionButton
                      type="submit"
                      disabled={loading || googleLoading || !supabaseReady}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition shadow-md disabled:opacity-60"
                    >
                      {loading ? 'جارٍ إنشاء الحساب...' : 'إنشاء الحساب وإرسال رمز التحقق'}
                    </MotionButton>

                    <div className="relative flex items-center py-1">
                      <div className="flex-1 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                      <span className="px-3 text-[11px] text-slate-500 dark:text-[#B8D6CD]">أو</span>
                      <div className="flex-1 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                    </div>

                    <MotionButton
                      type="button"
                      disabled={loading || googleLoading || !supabaseReady}
                      onClick={handleGoogleSignIn}
                      className="w-full py-2.5 px-4 rounded-2xl border border-emerald-900/18 dark:border-[#7FE0C7]/25 bg-white/85 dark:bg-white/[0.08] text-slate-900 dark:text-white font-semibold text-sm hover:bg-white dark:hover:bg-white/[0.14] transition shadow-sm disabled:opacity-60 flex items-center justify-center gap-2.5"
                    >
                      <GoogleBrandMark />
                      <span>{googleLoading ? 'جارٍ التحويل إلى Google...' : 'المتابعة باستخدام Google'}</span>
                    </MotionButton>
                  </form>
                )}

                {mode === 'owner_otp' && (
                  confirmedState ? (
                    <motion.div
                      variants={buildSuccessConfirmVariants(reduced)}
                      initial="initial"
                      animate="animate"
                      className="py-6 text-center space-y-4"
                    >
                      <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon-active text-white flex items-center justify-center shadow-[0_0_32px_rgba(28,168,138,0.55)]">
                        <CheckCircle2 className="w-9 h-9 relative z-10" />
                      </div>
                      <h2 className="text-xl font-bold">تم تأكيد الدخول بنجاح</h2>
                      <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                        جارٍ تجهيز متاجرك وفروعك...
                      </p>
                    </motion.div>
                  ) : (
                    <form onSubmit={handleVerifyOwnerOtp} className="space-y-5 text-center">
                      <div className="mx-auto w-14 h-14 rounded-2xl ios-glass-icon !bg-emerald-500/15 !border-emerald-400/40 text-emerald-500 flex items-center justify-center">
                        <Mail className="w-6 h-6 relative z-10" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-xl font-bold">أدخل رمز التحقق (6 أرقام)</h2>
                        <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                          تم إرسال الرمز عبر البريد إلى: <span className="font-mono-tabular font-semibold">{email}</span>
                        </p>
                      </div>

                      <div dir="ltr" className="flex items-center justify-center gap-2">
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              otpInputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            maxLength={6}
                            aria-label={`الخانة ${idx + 1} من رمز التحقق`}
                            value={digit}
                            onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                            className={`w-11 h-13 sm:w-12 sm:h-14 rounded-2xl text-center text-lg font-mono-tabular font-bold border transition focus:outline-none ${
                              digit
                                ? 'border-[#1CA88A] bg-white/85 dark:bg-[#0F3D36]/90 shadow-[0_0_16px_rgba(28,168,138,0.28)]'
                                : 'border-emerald-900/15 dark:border-[#7FE0C7]/25 bg-white/55 dark:bg-white/[0.06] focus:border-[#1CA88A] focus:ring-2 focus:ring-[#1CA88A]/40'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        <MotionButton
                          type="submit"
                          disabled={loading}
                          className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:brightness-110 transition shadow-md flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {loading ? 'جارٍ التحقق...' : 'تأكيد والدخول'}
                        </MotionButton>
                        <MotionButton
                          type="button"
                          disabled={loading || resendCooldown > 0}
                          onClick={handleResendOwnerOtp}
                          className="px-4 py-3 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-xs font-semibold hover:bg-white/10 transition flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {resendCooldown > 0 ? `(${resendCooldown}ث)` : 'إعادة إرسال'}
                        </MotionButton>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchMode('owner_login')}
                        className="text-xs text-slate-600 dark:text-[#B8D6CD] underline"
                      >
                        تغيير البريد الإلكتروني
                      </button>
                    </form>
                  )
                )}

                {mode === 'employee_login' && (
                  <form onSubmit={handleRequestEmployeeCode} className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
                          <BadgeCheck className="w-5 h-5 relative z-10" />
                        </span>
                        <div>
                          <h2 className="text-lg font-bold">بوابة دخول الموظفين</h2>
                          <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                            ادخل بالبريد وكود التوظيف الأول (6 أرقام). يُطلب كود المدير في أول دخول فقط.
                          </p>
                        </div>
                      </div>
                      {(empEmail || employmentCode) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEmpEmail('');
                            setEmploymentCode('');
                            setHasSavedEmployeeHint(false);
                            setSavedEmployeeLoginHint(null);
                          }}
                          className="text-[11px] text-slate-500 dark:text-[#B8D6CD] hover:underline shrink-0"
                        >
                          تبديل الموظف
                        </button>
                      )}
                    </div>

                    {hasSavedEmployeeHint && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          بيانات الموظف محفوظة: سيتم دخولك مباشرة بكود التوظيف الأول دون الحاجة لكود موافقة جديد.
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label htmlFor="emp-email" className="block text-xs font-medium">
                        البريد الإلكتروني للموظف
                      </label>
                      <div className="relative">
                        <span className={`w-7 h-7 rounded-lg ios-glass-icon ${SECTION_ICON_COLORS.customers.glassTint} ${SECTION_ICON_COLORS.customers.iconText} flex items-center justify-center absolute top-1/2 -translate-y-1/2 right-2 pointer-events-none`}>
                          <Mail className="w-3.5 h-3.5 relative z-10" />
                        </span>
                        <input
                          id="emp-email"
                          type="email"
                          value={empEmail}
                          onChange={(e) => setEmpEmail(e.target.value)}
                          placeholder="staff@company.com"
                          className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-11 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="emp-code" className="block text-xs font-medium">
                        كود التوظيف الأول (6 أرقام من المدير)
                      </label>
                      <div className="relative">
                        <span className={`w-7 h-7 rounded-lg ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center absolute top-1/2 -translate-y-1/2 right-2 pointer-events-none`}>
                          <KeyRound className="w-3.5 h-3.5 relative z-10" />
                        </span>
                        <input
                          id="emp-code"
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={6}
                          value={employmentCode}
                          onChange={(e) => setEmploymentCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="123456"
                          className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-11 pl-3 py-2.5 text-sm font-mono-tabular tracking-[0.22em] focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                        />
                      </div>
                    </div>

                    <MotionButton
                      type="submit"
                      disabled={loading || !supabaseReady}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition shadow-md disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      <span>
                        {loading
                          ? 'جارٍ التحقق والدخول...'
                          : hasSavedEmployeeHint
                            ? 'دخول مباشر بكود التوظيف الأول'
                            : 'الدخول بكود التوظيف'}
                      </span>
                      <ArrowLeft className="w-4 h-4" />
                    </MotionButton>
                  </form>
                )}

                {mode === 'employee_otp' && (
                  confirmedState ? (
                    <motion.div
                      variants={buildSuccessConfirmVariants(reduced)}
                      initial="initial"
                      animate="animate"
                      className="py-6 text-center space-y-4"
                    >
                      <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon-active text-white flex items-center justify-center shadow-[0_0_32px_rgba(28,168,138,0.55)]">
                        <CheckCircle2 className="w-9 h-9 relative z-10" />
                      </div>
                      <h2 className="text-xl font-bold">أهلاً {requestedEmployeeName}</h2>
                      <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                        تمت المصادقة على دخولك إلى متجر {requestedOrgName}...
                      </p>
                    </motion.div>
                  ) : (
                    <form onSubmit={handleVerifyEmployeeOtp} className="space-y-5 text-center">
                      <div className="mx-auto w-14 h-14 rounded-2xl ios-glass-icon !bg-purple-500/15 !border-purple-400/40 text-purple-400 flex items-center justify-center">
                        <KeyRound className="w-6 h-6 relative z-10" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-xl font-bold">كود موافقة صاحب المتجر (6 أرقام)</h2>
                        <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                          وصل كود الدخول الآن إلى حساب صاحب المتجر (<span className="font-semibold">{requestedOrgName}</span>).
                        </p>
                      </div>

                      <div dir="ltr" className="flex items-center justify-center gap-2">
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              otpInputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            maxLength={6}
                            aria-label={`الخانة ${idx + 1} من كود موافقة الموظف`}
                            value={digit}
                            onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                            className={`w-11 h-13 sm:w-12 sm:h-14 rounded-2xl text-center text-lg font-mono-tabular font-bold border transition focus:outline-none ${
                              digit
                                ? 'border-[#1CA88A] bg-white/85 dark:bg-[#0F3D36]/90 shadow-[0_0_16px_rgba(28,168,138,0.28)]'
                                : 'border-emerald-900/15 dark:border-[#7FE0C7]/25 bg-white/55 dark:bg-white/[0.06] focus:border-[#1CA88A] focus:ring-2 focus:ring-[#1CA88A]/40'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        <MotionButton
                          type="submit"
                          disabled={loading}
                          className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:brightness-110 transition shadow-md flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {loading ? 'جارٍ التحقق...' : 'تأكيد كود الدخول'}
                        </MotionButton>
                        <MotionButton
                          type="button"
                          disabled={loading || resendCooldown > 0}
                          onClick={handleResendEmployeeOtp}
                          className="px-4 py-3 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-xs font-semibold hover:bg-white/10 transition flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {resendCooldown > 0 ? `(${resendCooldown}ث)` : 'طلب كود جديد'}
                        </MotionButton>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchMode('employee_login')}
                        className="text-xs text-slate-600 dark:text-[#B8D6CD] underline"
                      >
                        تعديل بيانات الموظف
                      </button>
                    </form>
                  )
                )}

                {mode === 'recovery' && (
                  <form onSubmit={handleRecovery} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xl font-bold">استعادة كلمة المرور</h2>
                        <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                          سنرسل لك رمز تحقق من 6 أرقام عبر البريد الإلكتروني
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchMode('owner_login')}
                        className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
                      >
                        العودة للدخول
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="rec-email" className="block text-xs font-medium">
                        البريد الإلكتروني المسجل
                      </label>
                      <input
                        id="rec-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@business.com"
                        className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                      />
                    </div>
                    <MotionButton
                      type="submit"
                      disabled={loading || !supabaseReady}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition"
                    >
                      {loading ? 'جارٍ الإرسال...' : 'إرسال رمز الاستعادة (6 أرقام)'}
                    </MotionButton>
                  </form>
                )}

                {mode === 'recovery_otp' && (
                  confirmedState ? (
                    <motion.div
                      variants={buildSuccessConfirmVariants(reduced)}
                      initial="initial"
                      animate="animate"
                      className="py-6 text-center space-y-4"
                    >
                      <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon-active text-white flex items-center justify-center shadow-[0_0_32px_rgba(28,168,138,0.55)]">
                        <CheckCircle2 className="w-9 h-9 relative z-10" />
                      </div>
                      <h2 className="text-xl font-bold">تم تحديث كلمة المرور بنجاح</h2>
                      <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                        جارٍ الدخول إلى مساحة العمل...
                      </p>
                    </motion.div>
                  ) : (
                    <form onSubmit={handleCompleteRecovery} className="space-y-5 text-center">
                      <div className="mx-auto w-14 h-14 rounded-2xl ios-glass-icon !bg-amber-500/15 !border-amber-400/40 text-amber-500 flex items-center justify-center">
                        <KeyRound className="w-6 h-6 relative z-10" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-xl font-bold">أدخل رمز الاستعادة (6 أرقام)</h2>
                        <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                          تم إرسال الرمز إلى: <span className="font-mono-tabular font-semibold">{email}</span>
                        </p>
                      </div>

                      <div dir="ltr" className="flex items-center justify-center gap-2">
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              otpInputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            maxLength={6}
                            aria-label={`الخانة ${idx + 1} من رمز الاستعادة`}
                            value={digit}
                            onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                            className={`w-11 h-13 sm:w-12 sm:h-14 rounded-2xl text-center text-lg font-mono-tabular font-bold border transition focus:outline-none ${
                              digit
                                ? 'border-[#1CA88A] bg-white/85 dark:bg-[#0F3D36]/90 shadow-[0_0_16px_rgba(28,168,138,0.28)]'
                                : 'border-emerald-900/15 dark:border-[#7FE0C7]/25 bg-white/55 dark:bg-white/[0.06] focus:border-[#1CA88A] focus:ring-2 focus:ring-[#1CA88A]/40'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="space-y-1.5 text-right">
                        <label htmlFor="rec-new-pass" className="block text-xs font-medium">
                          كلمة المرور الجديدة (6 أحرف فأكثر)
                        </label>
                        <input
                          id="rec-new-pass"
                          type="password"
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        <MotionButton
                          type="submit"
                          disabled={loading}
                          className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:brightness-110 transition shadow-md flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {loading ? 'جارٍ التحديث...' : 'تأكيد وتحديث كلمة المرور'}
                        </MotionButton>
                        <MotionButton
                          type="button"
                          disabled={loading || resendCooldown > 0}
                          onClick={handleResendRecoveryOtp}
                          className="px-4 py-3 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-xs font-semibold hover:bg-white/10 transition flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {resendCooldown > 0 ? `(${resendCooldown}ث)` : 'إعادة إرسال'}
                        </MotionButton>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchMode('recovery')}
                        className="text-xs text-slate-600 dark:text-[#B8D6CD] underline"
                      >
                        تغيير البريد الإلكتروني
                      </button>
                    </form>
                  )
                )}
              </motion.div>
            </AnimatePresence>
          </motion.section>
        </div>
      </main>
    </div>
  );
};
