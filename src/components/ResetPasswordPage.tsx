import { useEffect, useState, type FormEvent } from 'react';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { CheckCircle2, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { auth } from '../lib/firebase';

type PageState = 'checking' | 'ready' | 'success' | 'error';

function getFriendlyError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  if (code === 'auth/expired-action-code') return 'انتهت صلاحية رابط الاستعادة. اطلب رابطاً جديداً من التطبيق.';
  if (code === 'auth/invalid-action-code') return 'رابط الاستعادة غير صالح أو تم استخدامه مسبقاً. اطلب رابطاً جديداً.';
  if (code === 'auth/user-disabled') return 'هذا الحساب موقوف حالياً. تواصل مع الدعم.';
  if (code === 'auth/weak-password') return 'كلمة المرور ضعيفة. استخدم 6 أحرف على الأقل.';
  if (code === 'auth/network-request-failed') return 'تعذر الاتصال بالإنترنت. تحقق من الاتصال وحاول مجدداً.';
  return 'تعذر إكمال العملية. اطلب رابط استعادة جديداً ثم حاول مرة أخرى.';
}

export default function ResetPasswordPage() {
  const [pageState, setPageState] = useState<PageState>('checking');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const actionCode = params.get('oobCode');

    if (mode !== 'resetPassword' || !actionCode) {
      setError('رابط الاستعادة غير مكتمل. افتح أحدث رسالة استعادة وصلتك.');
      setPageState('error');
      return;
    }

    setCode(actionCode);
    verifyPasswordResetCode(auth, actionCode)
      .then((verifiedEmail) => {
        setEmail(verifiedEmail);
        setPageState('ready');
      })
      .catch((verificationError: unknown) => {
        setError(getFriendlyError(verificationError));
        setPageState('error');
      });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setPageState('checking');
    try {
      await confirmPasswordReset(auth, code, password);
      setPassword('');
      setConfirmPassword('');
      setPageState('success');
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (submitError) {
      setError(getFriendlyError(submitError));
      setPageState('ready');
    }
  }

  return (
    <main dir="rtl" className="min-h-screen bg-[#071B16] px-4 py-10 text-white flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#7FE0C7]/20 bg-[#0F3D36] text-[#7FE0C7] shadow-lg">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <p className="text-xs font-semibold tracking-[0.28em] text-[#7FE0C7]">MANAGER</p>
          <h1 className="mt-3 text-2xl font-bold">استعادة كلمة المرور</h1>
          <p className="mt-2 text-sm leading-6 text-[#B8D6CD]">أنشئ كلمة مرور جديدة وآمنة لحسابك.</p>
        </div>

        <section className="rounded-3xl border border-[#7FE0C7]/15 bg-[#0D2922] p-6 shadow-2xl sm:p-8">
          {pageState === 'checking' && (
            <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-[#B8D6CD]">
              <LoaderCircle className="h-7 w-7 animate-spin text-[#7FE0C7]" />
              جارٍ التحقق من رابط الاستعادة...
            </div>
          )}

          {pageState === 'ready' && (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="rounded-xl border border-[#7FE0C7]/15 bg-[#071B16]/70 px-4 py-3 text-sm">
                <p className="text-xs text-[#B8D6CD]">الحساب</p>
                <p className="mt-1 break-all font-medium">{email}</p>
              </div>

              <div>
                <label htmlFor="new-password" className="mb-2 block text-sm font-medium">كلمة المرور الجديدة</label>
                <div className="relative">
                  <KeyRound className="absolute right-3 top-3.5 h-4 w-4 text-[#7FE0C7]" />
                  <input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={6}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="6 أحرف على الأقل"
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#071B16] py-3 pl-4 pr-10 text-sm outline-none transition focus:border-[#7FE0C7] focus:ring-2 focus:ring-[#7FE0C7]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-2 block text-sm font-medium">تأكيد كلمة المرور</label>
                <input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#071B16] px-4 py-3 text-sm outline-none transition focus:border-[#7FE0C7] focus:ring-2 focus:ring-[#7FE0C7]/20"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#B8D6CD]">
                <input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} className="accent-[#1CA88A]" />
                إظهار كلمة المرور
              </label>

              {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">{error}</p>}

              <button type="submit" className="w-full rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] px-4 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110">
                حفظ كلمة المرور الجديدة
              </button>
            </form>
          )}

          {pageState === 'success' && (
            <div className="py-5 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-[#7FE0C7]" />
              <h2 className="mt-4 text-xl font-bold">تم تحديث كلمة المرور</h2>
              <p className="mt-2 text-sm leading-6 text-[#B8D6CD]">أصبحت كلمة المرور الجديدة جاهزة. يمكنك الآن تسجيل الدخول إلى MANAGER.</p>
              <a href="/" className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] px-4 py-3 text-sm font-bold text-white">الانتقال إلى تسجيل الدخول</a>
            </div>
          )}

          {pageState === 'error' && (
            <div className="py-4 text-center">
              <p role="alert" className="text-sm leading-7 text-red-200">{error}</p>
              <a href="/" className="mt-6 inline-flex w-full items-center justify-center rounded-xl border border-[#7FE0C7]/20 px-4 py-3 text-sm font-semibold text-[#7FE0C7]">العودة إلى MANAGER</a>
            </div>
          )}
        </section>
        <p className="mt-6 text-center text-xs text-[#7E9E94]">اتصال آمن عبر Firebase Authentication</p>
      </div>
    </main>
  );
}
