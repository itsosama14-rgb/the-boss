import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-[#F3FAF7] dark:bg-[#0B1D17] p-6"
        >
          <div className="glass-panel max-w-lg w-full rounded-2xl p-6 text-right space-y-4">
            <h1 className="text-xl font-bold text-red-600 dark:text-red-400">
              حدث خطأ غير متوقع في الواجهة
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#B8D6CD] leading-relaxed">
              نعتذر عن هذا الخلل. تم تسجيل تفاصيل الخطأ ويمكنك إعادة تحميل الصفحة للمتابعة بأمان.
            </p>
            <div className="text-xs font-mono-tabular bg-emerald-950/5 dark:bg-[#0B1D17]/75 p-3 rounded-xl text-slate-700 dark:text-[#B8D6CD] overflow-x-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-medium hover:brightness-110 transition"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
