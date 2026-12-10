import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  recoverPassword,
  registerWithEmail,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  translateAuthErrorAr,
} from '../lib/firebase';
import type { AppLang, ThemeMode } from '../types/manager';
import { ManagerLogo } from './ManagerLogo';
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

  const activeMode: AuthScreenMode = needsEmailVerification ? 'verify' : mode;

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
    <div className="min-h-screen flex flex-col bg-slate-100 dark:bg-[#101B35] text-slate-900 dark:text-white transition-colors">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <ManagerLogo />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 hover:bg-white/60 dark:hover:bg-white/10 transition whitespace-nowrap shrink-0"
          >
            {lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}
          </button>
          <button
            type="button"
            aria-label="تبديل المظهر"
            onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-xl border border-slate-300 dark:border-white/15 hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Brand Summary Panel */}
          <section className="order-2 lg:order-1 lg:col-span-6 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#5B8DEF]">
                منصة إدارة المؤسسات التجارية متعددة المتاجر
              </p>
              <h1 className="text-3xl lg:text-4xl font-bold leading-snug text-balance">
                نظام MANAGER المتكامل لإدارة متاجرك وفروعك ومبيعاتك بدقة عالية
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#C5CBD6] leading-relaxed">
                أدر نقاط البيع، المخزون متعدد المستودعات، المحاسبة متعددة العملات، الموظفين
                والصلاحيات، والعمل دون اتصال بالإنترنت مع مزامنة سحابية تلقائية ومساعد ذكي.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-white/10 text-sm">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">متعدد المتاجر والفروع</p>
                <p className="text-xs text-slate-500 dark:text-[#C5CBD6] mt-1">
                  عزل كامل للبيانات وصلاحيات دقيقة لكل فرع ومستودع.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">العمل دون إنترنت</p>
                <p className="text-xs text-slate-500 dark:text-[#C5CBD6] mt-1">
                  حفظ محلي في IndexedDB ومنع التكرار مع كشف التعارضات.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">محاسبة وتكلفة فعلية</p>
                <p className="text-xs text-slate-500 dark:text-[#C5CBD6] mt-1">
                  حساب الأرباح من COGS والمصروفات الفعلية والعملات التاريخية.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">المساعد الذكي بالعربية</p>
                <p className="text-xs text-slate-500 dark:text-[#C5CBD6] mt-1">
                  إجابات فورية من بياناتك الحقيقية فقط مع احترام الصلاحيات.
                </p>
              </div>
            </div>
          </section>

          {/* Interactive Auth Card */}
          <section className="order-1 lg:order-2 lg:col-span-6 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
              >
                {successMsg}
              </div>
            )}

            {activeMode === 'verify' ? (
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-7 h-7 text-[#5B8DEF]" />
                  <div>
                    <h2 className="text-xl font-bold">تأكيد البريد الإلكتروني</h2>
                    <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">
                      تم إرسال رابط التفعيل إلى: {currentUser?.email}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-[#C5CBD6] leading-relaxed">
                  يرجى فتح بريدك الإلكتروني والضغط على رابط التحقق لحماية حسابك ومنشأتك، ثم الضغط
                  على زر التحقق أدناه للمتابعة.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onRefreshVerification}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B8DEF] text-white text-sm font-medium hover:bg-[#4a7de0] transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    تم التأكيد، متابعة
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerify}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-medium hover:bg-white/10 transition flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    إعادة الإرسال
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs text-slate-500 dark:text-[#C5CBD6] underline"
                >
                  تسجيل الخروج واستخدام حساب آخر
                </button>
              </div>
            ) : activeMode === 'welcome' ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-2xl font-bold">مرحباً بك في MANAGER</h2>
                  <p className="text-sm text-slate-500 dark:text-[#C5CBD6] mt-1">
                    اختر طريقة الدخول للوصول إلى منشآتك ومتاجرك.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full py-3 px-4 rounded-xl bg-[#5B8DEF] text-white font-semibold text-sm hover:bg-[#4a7de0] transition shadow-sm flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {loading ? 'جارٍ تسجيل الدخول...' : 'الدخول السريع بحساب Google'}
                </button>

                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
                  <span className="shrink mx-3 text-xs text-slate-400">أو عبر البريد الإلكتروني</span>
                  <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setMode('login');
                    }}
                    className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-medium hover:bg-slate-200/50 dark:hover:bg-white/10 transition flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" />
                    تسجيل الدخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setMode('register');
                    }}
                    className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-medium hover:bg-slate-200/50 dark:hover:bg-white/10 transition flex items-center justify-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" />
                    إنشاء حساب مدير
                  </button>
                </div>
              </div>
            ) : activeMode === 'login' ? (
              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">تسجيل الدخول</h2>
                  <button
                    type="button"
                    onClick={() => setMode('welcome')}
                    className="text-xs text-[#5B8DEF] hover:underline"
                  >
                    العودة للخيارات
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute top-3 right-3 text-slate-400" />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="manager@company.com"
                      className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 pr-10 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 absolute top-3 right-3 text-slate-400" />
                    <input
                      id="auth-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 pr-10 pl-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('recovery')}
                    className="text-[#5B8DEF] hover:underline"
                  >
                    نسيت كلمة المرور؟
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className="text-slate-500 dark:text-[#C5CBD6] hover:underline"
                  >
                    ليس لديك حساب؟ أنشئ حساباً
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#5B8DEF] text-white font-semibold text-sm hover:bg-[#4a7de0] transition"
                >
                  {loading ? 'جارٍ التحقق...' : 'دخول إلى الحساب'}
                </button>
              </form>
            ) : activeMode === 'register' ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">إنشاء حساب مدير جديد</h2>
                  <button
                    type="button"
                    onClick={() => setMode('welcome')}
                    className="text-xs text-[#5B8DEF] hover:underline"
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
                    className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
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
                    className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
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
                    className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#5B8DEF] text-white font-semibold text-sm hover:bg-[#4a7de0] transition"
                >
                  {loading ? 'جارٍ الإنشاء...' : 'إنشاء الحساب والبدء بالتأسيس'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRecovery} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">استعادة كلمة المرور</h2>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-xs text-[#5B8DEF] hover:underline"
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
                    className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/60 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B8DEF]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#5B8DEF] text-white font-semibold text-sm hover:bg-[#4a7de0] transition"
                >
                  {loading ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
