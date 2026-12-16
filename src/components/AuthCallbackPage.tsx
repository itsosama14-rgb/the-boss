import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { completeGoogleOAuthCallback, translateSupabaseErrorAr } from '../lib/supabase';
import { buildSuccessConfirmVariants, MOTION_EASE } from '../utils/motionPresets';
import { ManagerLogo } from './ManagerLogo';
import { AnimatedAlertBanner, MotionButton } from './MotionPrimitives';

interface AuthCallbackPageProps {
  onComplete: () => void;
}

export const AuthCallbackPage: React.FC<AuthCallbackPageProps> = ({ onComplete }) => {
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [errorMsg, setErrorMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  useEffect(() => {
    let active = true;
    let redirectTimer: number | undefined;

    if (typeof window !== 'undefined' && window.opener && window.opener !== window) {
      try {
        window.opener.postMessage(
          {
            type: 'MANAGER_GOOGLE_OAUTH_CALLBACK',
            search: window.location.search,
            hash: window.location.hash,
          },
          window.location.origin,
        );
        setStatus('success');
        window.setTimeout(() => {
          window.close();
        }, 120);
        return undefined;
      } catch {
        // Fall through to standard in-tab callback exchange if opener is inaccessible
      }
    }

    const finalizeOAuth = async () => {
      try {
        await completeGoogleOAuthCallback();
        if (!active) return;
        setStatus('success');
        redirectTimer = window.setTimeout(() => {
          if (!active) return;
          window.history.replaceState(null, '', '/');
          onComplete();
        }, reduced ? 50 : 520);
      } catch (err) {
        if (!active) return;
        setErrorMsg(translateSupabaseErrorAr(err));
        setStatus('error');
      }
    };

    void finalizeOAuth();

    return () => {
      active = false;
      if (redirectTimer !== undefined) {
        window.clearTimeout(redirectTimer);
      }
    };
  }, [onComplete, reduced]);

  const handleReturnToLogin = () => {
    window.history.replaceState(null, '', '/');
    onComplete();
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col ambient-workspace-bg text-slate-900 dark:text-white">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <ManagerLogo />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <motion.section
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: reduced ? 0.01 : 0.35, ease: MOTION_EASE }}
          className="w-full max-w-md glassy-otp-card rounded-3xl p-8 text-center space-y-5"
        >
          {status === 'processing' && (
            <>
              <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon !bg-emerald-500/15 !border-emerald-400/35 text-[#1CA88A] flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin relative z-10" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-bold">جارٍ إتمام تسجيل الدخول عبر Google</h1>
                <p className="text-xs text-slate-600 dark:text-[#B8D6CD] leading-relaxed">
                  يتم الآن التحقق من الجلسة وحفظها بأمان للانتقال إلى مساحة العمل الخاصة بك...
                </p>
              </div>
            </>
          )}

          {status === 'success' && (
            <motion.div
              variants={buildSuccessConfirmVariants(reduced)}
              initial="initial"
              animate="animate"
              className="space-y-4 py-2"
            >
              <div className="mx-auto w-16 h-16 rounded-2xl ios-glass-icon-active text-white flex items-center justify-center shadow-[0_0_32px_rgba(28,168,138,0.55)]">
                <CheckCircle2 className="w-9 h-9 relative z-10" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold">تم تسجيل الدخول عبر Google بنجاح</h1>
                <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                  جارٍ فتح متجرك واستعادة بياناتك...
                </p>
              </div>
            </motion.div>
          )}

          {status === 'error' && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold">تعذر إتمام الدخول عبر Google</h1>
                <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                  يمكنك المحاولة مرة أخرى أو استخدام البريد الإلكتروني وكلمة المرور.
                </p>
              </div>

              <AnimatedAlertBanner message={errorMsg} tone="error" lang="ar" className="rounded-2xl px-4 text-right" />

              <MotionButton
                type="button"
                onClick={handleReturnToLogin}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold text-sm hover:brightness-110 transition shadow-md flex items-center justify-center gap-2"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى تسجيل الدخول</span>
              </MotionButton>
            </div>
          )}
        </motion.section>
      </main>
    </div>
  );
};

export default AuthCallbackPage;
