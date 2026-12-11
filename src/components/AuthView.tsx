import React, { useState } from 'react';
import {
  ArrowLeft,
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
  UserPlus,
  WifiOff,
} from 'lucide-react';
import {
  recoverPassword,
  registerWithEmail,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  translateAuthErrorAr,
} from '../lib/firebase';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { AppLang, ThemeMode } from '../types/manager';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE } from '../utils/motionPresets';
import { ManagerLogo } from './ManagerLogo';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';
import type { User } from 'firebase/auth';

type AuthScreenMode = 'welcome' | 'login' | 'register' | 'recovery' | 'verify';

interface AuthViewProps {
  currentUser: User | null;
  theme: ThemeMode;
  lang: AppLang;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLang: (l: AppLang) => void;
  onRefreshVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const AuthView: React.FC<AuthViewProps> = ({
  currentUser,
  theme,
  lang,
  onChangeTheme,
  onChangeLang,
  onRefreshVerification,
  onSignOut,
}) => {
  const needsEmailVerification = Boolean(currentUser && !currentUser.emailVerified);
  const [mode, setMode] = useState<AuthScreenMode>(needsEmailVerification ? 'verify' : 'welcome');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  const activeMode: AuthScreenMode = needsEmailVerification ? 'verify' : mode;

  const switchMode = (nextMode: AuthScreenMode) => {
    setErrorMsg('');
    setSuccessMsg('');
    setMode(nextMode);
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!displayName.trim() || !email.trim() || password.length < 6) {
      setErrorMsg('يرجى إدخال الاسم الكامل والبريد الإلكتروني وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    setLoading(true);
    try {
      await registerWithEmail(email, password, displayName);
      setSuccessMsg('تم إنشاء الحساب وإرسال رابط التحقق إلى بريدك الإلكتروني.');
      setMode('verify');
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!email.trim()) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني لاستعادة كلمة المرور.');
      return;
    }
    setLoading(true);
    try {
      await recoverPassword(email);
      setSuccessMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerify = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      await resendVerificationEmail();
      setSuccessMsg('تم إعادة إرسال رسالة التحقق بنجاح.');
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col ambient-workspace-bg text-slate-900 dark:text-white transition-colors">
      {/* Top Bar */}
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

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Brand Summary Panel */}
          <section className="order-2 lg:order-1 lg:col-span-6 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-[#0F6B5B] dark:text-[#7FE0C7]">
                منصة إدارة المؤسسات التجارية متعددة المتاجر
              </p>
              <h1 className="text-3xl lg:text-4xl font-bold leading-snug text-balance">
                نظام MANAGER المتكامل لإدارة متاجرك وفروعك ومبيعاتك بدقة عالية
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#B8D6CD] leading-relaxed">
                أدر نقاط البيع، المخزون متعدد المستودعات، المحاسبة متعددة العملات، الموظفين
                والصلاحيات، والعمل دون اتصال بالإنترنت مع مزامنة سحابية تلقائية ومساعد ذكي.
              </p>
            </div>

            <MotionStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-emerald-900/12 dark:border-[#7FE0C7]/15 text-sm">
              <MotionStaggerItem className="flex items-start gap-2.5">
                <span className={`w-8 h-8 rounded-[10px] ios-glass-icon ${SECTION_ICON_COLORS.stores.glassTint} ${SECTION_ICON_COLORS.stores.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <Building2 className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">متعدد المتاجر والفروع</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    عزل كامل للبيانات وصلاحيات دقيقة لكل فرع ومستودع.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem className="flex items-start gap-2.5">
                <span className={`w-8 h-8 rounded-[10px] ios-glass-icon ${SECTION_ICON_COLORS.suppliers.glassTint} ${SECTION_ICON_COLORS.suppliers.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <WifiOff className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">العمل دون إنترنت</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    حفظ محلي في IndexedDB ومنع التكرار مع كشف التعارضات.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem className="flex items-start gap-2.5">
                <span className={`w-8 h-8 rounded-[10px] ios-glass-icon ${SECTION_ICON_COLORS.accounting.glassTint} ${SECTION_ICON_COLORS.accounting.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <TrendingUp className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">محاسبة وتكلفة فعلية</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    حساب الأرباح من COGS والمصروفات الفعلية والعملات التاريخية.
                  </p>
                </div>
              </MotionStaggerItem>
              <MotionStaggerItem className="flex items-start gap-2.5">
                <span className={`w-8 h-8 rounded-[10px] ios-glass-icon ${SECTION_ICON_COLORS.inventory.glassTint} ${SECTION_ICON_COLORS.inventory.iconText} flex items-center justify-center shrink-0 mt-0.5`}>
                  <Sparkles className="w-4 h-4 relative z-10" />
                </span>
                <div>
                  <p className="font-semibold text-[#0B1D17] dark:text-white">المساعد الذكي بالعربية</p>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                    إجابات فورية من بياناتك الحقيقية فقط مع احترام الصلاحيات.
                  </p>
                </div>
              </MotionStaggerItem>
            </MotionStaggerGrid>
          </section>

          {/* Interactive Auth Card */}
          <section className="order-1 lg:order-2 lg:col-span-6 glassy-otp-card rounded-3xl p-6 sm:p-8 flex flex-col justify-center overflow-x-clip">
            <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} className="mb-4 rounded-2xl px-4" />
            <AnimatedAlertBanner message={successMsg} tone="status" lang={lang} className="mb-4 rounded-2xl px-4" />

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeMode}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
                animate={
                  reduced
                    ? { opacity: 1, transition: { duration: 0.01 } }
                    : { opacity: 1, y: 0, scale: 1, transition: { duration: 0.3, ease: MOTION_EASE } }
                }
                exit={
                  reduced
                    ? { opacity: 0, transition: { duration: 0.01 } }
                    : { opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.16, ease: MOTION_EASE } }
                }
              >
            {activeMode === 'verify' ? (
              <div className="space-y-5 text-center">
                <div className={`mx-auto w-14 h-14 rounded-2xl ios-glass-icon ${SECTION_ICON_COLORS.sales.glassTint} ${SECTION_ICON_COLORS.sales.iconText} flex items-center justify-center`}>
                  <Mail className="w-6 h-6 relative z-10" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-bold">تحقق من بريدك الإلكتروني</h2>
                  <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                    تم إرسال رابط التفعيل إلى: <span className="font-mono-tabular font-semibold">{currentUser?.email}</span>
                  </p>
                </div>

                <div className="space-y-2.5 text-right">
                  <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/60 dark:bg-[#0F3D36]/55 border border-emerald-900/12 dark:border-[#7FE0C7]/15">
                    <div>
                      <p className="text-xs font-semibold">حماية حساب المنشأة</p>
                      <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD]">
                        افتح بريدك واضغط على رابط التحقق ثم اضغط متابعة بالأسفل
                      </p>
                    </div>
                    <ShieldCheck className="w-4 h-4 text-[#1CA88A] shrink-0" />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <MotionButton
                    type="button"
                    disabled={loading}
                    onClick={onRefreshVerification}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:brightness-110 transition shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    تم التأكيد، متابعة
                    <ArrowLeft className="w-4 h-4" />
                  </MotionButton>
                  <MotionButton
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerify}
                    className="px-4 py-3 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-sm font-medium hover:bg-white/10 transition flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    إعادة الإرسال
                  </MotionButton>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs text-slate-600 dark:text-[#B8D6CD] underline"
                >
                  تسجيل الخروج واستخدام حساب آخر
                </button>
              </div>
            ) : activeMode === 'welcome' ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-2xl font-bold">مرحباً بك في MANAGER</h2>
                  <p className="text-sm text-slate-600 dark:text-[#B8D6CD] mt-1">
                    اختر طريقة الدخول للوصول إلى منشآتك ومتاجرك.
                  </p>
                </div>

                <MotionButton
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition shadow-sm flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {loading ? 'جارٍ تسجيل الدخول...' : 'الدخول السريع بحساب Google'}
                </MotionButton>

                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                  <span className="shrink mx-3 text-xs text-slate-500 dark:text-[#B8D6CD]">أو عبر البريد الإلكتروني</span>
                  <div className="flex-grow border-t border-emerald-900/12 dark:border-[#7FE0C7]/15" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <MotionButton
                    type="button"
                    onClick={() => switchMode('login')}
                    className="py-2.5 px-4 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-sm font-medium hover:bg-emerald-950/5 dark:hover:bg-[#0F6B5B]/25 transition flex items-center justify-center gap-2"
                  >
                    <Lock className={`w-4 h-4 ${SECTION_ICON_COLORS.sales.iconText}`} />
                    تسجيل الدخول
                  </MotionButton>
                  <MotionButton
                    type="button"
                    onClick={() => switchMode('register')}
                    className="py-2.5 px-4 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-sm font-medium hover:bg-emerald-950/5 dark:hover:bg-[#0F6B5B]/25 transition flex items-center justify-center gap-2"
                  >
                    <UserPlus className={`w-4 h-4 ${SECTION_ICON_COLORS.employees.iconText}`} />
                    إنشاء حساب مدير
                  </MotionButton>
                </div>
              </div>
            ) : activeMode === 'login' ? (
              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">تسجيل الدخول</h2>
                  <button
                    type="button"
                    onClick={() => switchMode('welcome')}
                    className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
                  >
                    العودة للخيارات
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute top-3 right-3 text-[#0F6B5B]/60 dark:text-[#7FE0C7]/70" />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="manager@company.com"
                      className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-10 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 absolute top-3 right-3 text-[#0F6B5B]/60 dark:text-[#7FE0C7]/70" />
                    <input
                      id="auth-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/65 pr-10 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1CA88A]"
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
                    onClick={() => switchMode('register')}
                    className="text-slate-600 dark:text-[#B8D6CD] hover:underline"
                  >
                    ليس لديك حساب؟ أنشئ حساباً
                  </button>
                </div>

                <MotionButton
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition"
                >
                  {loading ? 'جارٍ التحقق...' : 'دخول إلى الحساب'}
                </MotionButton>
              </form>
            ) : activeMode === 'register' ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">إنشاء حساب مدير جديد</h2>
                  <button
                    type="button"
                    onClick={() => switchMode('welcome')}
                    className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
                  >
                    العودة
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
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition"
                >
                  {loading ? 'جارٍ الإنشاء...' : 'إنشاء الحساب والبدء بالتأسيس'}
                </MotionButton>
              </form>
            ) : (
              <form onSubmit={handleRecovery} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">استعادة كلمة المرور</h2>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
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
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition"
                >
                  {loading ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
                </MotionButton>
              </form>
            )}
              </motion.div>
            </AnimatePresence>
          </section>
        </div>
      </main>
    </div>
  );
};
