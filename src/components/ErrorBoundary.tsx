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
          className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#101B35] p-6"
        >
          <div className="glass-panel max-w-lg w-full rounded-2xl p-6 text-right space-y-4">
            <h1 className="text-xl font-bold text-red-600 dark:text-red-400">
              حدث خطأ غير متوقع في الواجهة
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              نعتذر عن هذا الخلل. تم تسجيل تفاصيل الخطأ ويمكنك إعادة تحميل الصفحة للمتابعة بأمان.
            </p>
            <div className="text-xs font-mono-tabular bg-slate-100 dark:bg-[#101B35]/70 p-3 rounded-xl text-slate-700 dark:text-slate-300 overflow-x-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#5B8DEF] text-white text-sm font-medium hover:bg-[#4a7de0] transition"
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
