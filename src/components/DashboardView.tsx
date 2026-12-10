import React, { useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import type {
  AppLang,
  Branch,
  CashSession,
  CurrencyConfig,
  Customer,
  ExpenseRecord,
  NavSectionId,
  NotificationItem,
  Organization,
  Product,
  ProductVariant,
  ReturnRecord,
  Sale,
  StockLevel,
  Store,
  Supplier,
  SyncQueueItem,
} from '../types/manager';
import { computeExecutiveDashboard, type DateFilterPreset } from '../utils/dashboardMetrics';
import { formatMoney } from '../utils/i18n';

interface DashboardViewProps {
  org: Organization;
  lang: AppLang;
  stores: Store[];
  branches: Branch[];
  products: Product[];
  variants: ProductVariant[];
  stockLevels: StockLevel[];
  sales: Sale[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  customers: Customer[];
  suppliers: Supplier[];
  cashSessions: CashSession[];
  notifications: NotificationItem[];
  currencies: CurrencyConfig[];
  syncQueue: SyncQueueItem[];
  selectedStoreId: string;
  selectedBranchId: string;
  isOnline: boolean;
  onNavigate: (section: NavSectionId) => void;
  onSyncNow: () => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  org,
  lang,
  stores,
  branches,
  products,
  variants,
  stockLevels,
  sales,
  returns,
  expenses,
  customers,
  suppliers,
  cashSessions,
  notifications,
  currencies,
  syncQueue,
  selectedStoreId,
  selectedBranchId,
  isOnline,
  onNavigate,
  onSyncNow,
}) => {
  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [displayCurrency, setDisplayCurrency] = useState(org.baseCurrency);

  const selectedCurrObj = currencies.find((c) => c.code === displayCurrency);
  const rateFromBase =
    selectedCurrObj && selectedCurrObj.rateToBase > 0 ? 1 / selectedCurrObj.rateToBase : 1;

  const data = useMemo(
    () =>
      computeExecutiveDashboard({
        stores,
        branches,
        products,
        variants,
        stockLevels,
        sales,
        returns,
        expenses,
        customers,
        suppliers,
        cashSessions,
        notifications,
        syncQueue,
        filter: {
          preset,
          customStart,
          customEnd,
          storeId: selectedStoreId || undefined,
          branchId: selectedBranchId || undefined,
          targetCurrency: displayCurrency,
          exchangeRateToTarget: rateFromBase,
        },
      }),
    [
      stores,
      branches,
      products,
      variants,
      stockLevels,
      sales,
      returns,
      expenses,
      customers,
      suppliers,
      cashSessions,
      notifications,
      syncQueue,
      preset,
      customStart,
      customEnd,
      selectedStoreId,
      selectedBranchId,
      displayCurrency,
      rateFromBase,
    ],
  );

  const maxTrendSale = Math.max(1, ...data.salesTrend.map((t) => t.sales));

  return (
    <div className="space-y-6">
      {/* Header & Real Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{lang === 'ar' ? 'لوحة القيادة التنفيذية' : 'Executive Dashboard'}</h1>
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6] mt-0.5">
            {org.name} · أرقام حية محسوبة مباشرة من قاعدة البيانات الفعلية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#172544] text-xs">
            {(
              [
                { id: 'today', label: 'اليوم' },
                { id: 'yesterday', label: 'أمس' },
                { id: 'week', label: 'هذا الأسبوع' },
                { id: 'month', label: 'هذا الشهر' },
                { id: 'custom', label: 'مخصص' },
              ] as Array<{ id: DateFilterPreset; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPreset(f.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition whitespace-nowrap ${
                  preset === f.id
                    ? 'bg-[#5B8DEF] text-white'
                    : 'text-slate-700 dark:text-[#C5CBD6] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="من تاريخ"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#172544] px-2.5 py-1.5 text-xs"
              />
              <input
                type="date"
                aria-label="إلى تاريخ"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#172544] px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          <select
            aria-label="عملة العرض"
            value={displayCurrency}
            onChange={(e) => setDisplayCurrency(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#172544] px-3 py-1.5 text-xs font-medium"
          >
            {currencies.length > 0 ? (
              currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))
            ) : (
              <option value={org.baseCurrency}>{org.baseCurrency}</option>
            )}
          </select>
        </div>
      </div>

      {/* 11 Real KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">مبيعات اليوم</p>
          <p className="text-xl font-bold tabular-nums">{formatMoney(data.todaySales, displayCurrency, lang)}</p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">مبيعات الشهر</p>
          <p className="text-xl font-bold tabular-nums">{formatMoney(data.monthlySales, displayCurrency, lang)}</p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">مجمل الربح (بعد COGS)</p>
          <p className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(data.grossProfit, displayCurrency, lang)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">صافي الربح (بعد المصروفات)</p>
          <p
            className={`text-xl font-bold tabular-nums ${
              data.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
            }`}
          >
            {formatMoney(data.netProfit, displayCurrency, lang)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">إجمالي المصروفات</p>
          <p className="text-xl font-bold tabular-nums">{formatMoney(data.totalExpenses, displayCurrency, lang)}</p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">قيمة المخزون (بالتكلفة)</p>
          <p className="text-xl font-bold tabular-nums">{formatMoney(data.inventoryValue, displayCurrency, lang)}</p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">ذمم العملاء (لك)</p>
          <p className="text-xl font-bold tabular-nums text-[#5B8DEF]">
            {formatMoney(data.customerReceivables, displayCurrency, lang)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-[#C5CBD6]">مستحقات الموردين (عليك)</p>
          <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(data.supplierLiabilities, displayCurrency, lang)}
          </p>
        </div>
      </div>

      {/* Infrastructure KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-[#C5CBD6]">المتاجر النشطة</span>
          <span className="text-lg font-bold tabular-nums">{data.activeStoresCount}</span>
        </div>
        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-[#C5CBD6]">الفروع النشطة</span>
          <span className="text-lg font-bold tabular-nums">{data.activeBranchesCount}</span>
        </div>
        <div className="glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs text-slate-500 dark:text-[#C5CBD6]">عمليات بانتظار المزامنة</span>
            <p className="text-xs font-medium mt-0.5">
              {isOnline ? 'متصل بالسحابة' : 'وضع عدم الاتصال'} ·{' '}
              <span className="tabular-nums font-bold">{data.pendingTransactionsCount}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncNow}
            className="px-3 py-1.5 rounded-xl bg-[#5B8DEF]/15 text-[#5B8DEF] text-xs font-medium hover:bg-[#5B8DEF]/25 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            مزامنة
          </button>
        </div>
      </div>

      {/* Charts & Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sales & Profit Trend Chart */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">أداء المبيعات والأرباح</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs text-[#5B8DEF] flex items-center gap-1 hover:underline"
            >
              التقارير التفصيلية
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.salesTrend.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-[#C5CBD6]">
                لا توجد مبيعات مسجلة في الفترة المختارة بعد.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="px-4 py-2 rounded-xl bg-[#5B8DEF] text-white text-xs font-semibold"
              >
                بدء أول فاتورة في نقطة البيع
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-44 flex items-end gap-2 pt-4">
                {data.salesTrend.map((point) => {
                  const hPct = Math.max(8, Math.round((point.sales / maxTrendSale) * 100));
                  return (
                    <div key={point.date} className="flex-1 flex flex-col items-center gap-1.5">
                      <span className="text-[10px] tabular-nums text-slate-500 dark:text-[#C5CBD6]">
                        {Math.round(point.sales)}
                      </span>
                      <div className="w-full max-w-[38px] bg-slate-200 dark:bg-white/10 rounded-t-lg h-32 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-[#5B8DEF] rounded-t-lg transition-all"
                          style={{ height: `${hPct}%` }}
                          title={`${point.date}: مبيعات ${point.sales} / ربح ${point.profit}`}
                        />
                      </div>
                      <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-[#C5CBD6]">
                        {point.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Branch Comparison */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold">مقارنة مبيعات الفروع</h2>
          {data.branchComparison.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-[#C5CBD6] py-8 text-center">
              لم يتم إضافة فروع بعد.
            </p>
          ) : (
            <div className="space-y-3">
              {data.branchComparison.map((b) => {
                const maxBranch = Math.max(1, ...data.branchComparison.map((x) => x.sales));
                const pct = Math.round((b.sales / maxBranch) * 100);
                return (
                  <div key={b.branchId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{b.branchName}</span>
                      <span className="tabular-nums">
                        {formatMoney(b.sales, displayCurrency, lang)} · {b.invoicesCount} فاتورة
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#5B8DEF] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Widgets: Best Selling, Low Stock, Recent Invoices, Cash Diffs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Best Selling & Low Stock */}
        <section className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">الأكثر مبيعاً وتنبيهات النقص</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs text-[#5B8DEF] hover:underline"
            >
              إدارة المخزون
            </button>
          </div>
          {data.bestSellingProducts.length === 0 && data.lowStockAlerts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-[#C5CBD6]">
              ستظهر هنا المنتجات الأكثر مبيعاً وتنبيهات الحد الأدنى فور إضافة المنتجات والمبيعات.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-[#C5CBD6] mb-2">
                  الأكثر مبيعاً
                </p>
                {data.bestSellingProducts.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد مبيعات بعد</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {data.bestSellingProducts.map((p) => (
                      <li key={p.productId} className="flex justify-between gap-2">
                        <span className="truncate">{p.name}</span>
                        <span className="tabular-nums font-medium">{p.qtySold} وحدة</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
                  تنبيهات نقص المخزون
                </p>
                {data.lowStockAlerts.length === 0 ? (
                  <p className="text-xs text-slate-400">جميع الأرصدة فوق الحد الأدنى</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {data.lowStockAlerts.map((l) => (
                      <li key={l.productId} className="flex justify-between gap-2 text-amber-700 dark:text-amber-300">
                        <span className="truncate">{l.name}</span>
                        <span className="tabular-nums font-bold">
                          {l.currentQty} / {l.minStock}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Recent Invoices & Cash Differences */}
        <section className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">أحدث الفواتير وفروقات الصندوق</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs text-[#5B8DEF] hover:underline"
            >
              سجل الفواتير
            </button>
          </div>
          {data.recentInvoices.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-[#C5CBD6]">
              لا توجد فواتير مسجلة حتى الآن.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#C5CBD6]">
                    <th className="py-2 text-right font-medium">الفاتورة</th>
                    <th className="py-2 text-right font-medium">العميل</th>
                    <th className="py-2 text-right font-medium">الموظف</th>
                    <th className="py-2 text-left font-medium">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentInvoices.map((inv) => (
                    <tr key={inv.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-2 font-mono-tabular font-medium">{inv.invoiceNumber}</td>
                      <td className="py-2">{inv.customerName || 'عميل نقدي'}</td>
                      <td className="py-2">{inv.employeeName}</td>
                      <td className="py-2 text-left tabular-nums font-semibold">
                        {formatMoney(inv.totalAmount, inv.currency, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.cashDifferences.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10">
              <p className="text-xs font-semibold text-red-500 mb-1">فروقات إغلاق الصناديق:</p>
              <ul className="space-y-1 text-xs">
                {data.cashDifferences.map((cd) => (
                  <li key={cd.sessionId} className="flex justify-between">
                    <span>{cd.cashierName}</span>
                    <span className="tabular-nums font-bold">
                      {formatMoney(cd.difference, displayCurrency, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
