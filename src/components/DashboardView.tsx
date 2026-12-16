import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Bell,
  Boxes,
  Building2,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  PieChart,
  Receipt,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SECTION_ICON_COLORS, UTILITY_ICON_COLORS } from '../utils/iconColors';
import {
  buildDropdownVariants,
  MOTION_EASE,
  MOTION_SPRING,
} from '../utils/motionPresets';
import {
  AnimatedNumber,
  GlassDropdown,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
  useSectionMotion,
} from './MotionPrimitives';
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
  actorName?: string;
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

const DONUT_COLORS = ['#0F6B5B', '#1CA88A', '#7FE0C7', '#0F3D36', '#38C9A7'];

function CircularGauge({
  pct,
  color,
  label,
  sublabel,
}: {
  pct: number;
  color: string;
  label: string;
  sublabel: string;
}) {
  const reduced = Boolean(useReducedMotion());
  const { isFirstVisit } = useSectionMotion();
  const safePct = Math.min(100, Math.max(0, pct));
  const r = 26;
  const c = 2 * Math.PI * r;
  const offset = c - (safePct / 100) * c;

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-slate-200 dark:text-white/10"
          />
          <motion.circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={c}
            initial={reduced || !isFirstVisit ? { strokeDashoffset: offset } : { strokeDashoffset: c }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: reduced ? 0.01 : 0.48, ease: MOTION_EASE }}
          />
        </svg>
        <span className="absolute text-xs font-bold tabular-nums">
          <AnimatedNumber value={safePct} formatter={(val) => `${Math.round(val)}%`} durationMs={400} />
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold truncate">{label}</p>
        <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD] truncate mt-0.5">{sublabel}</p>
      </div>
    </div>
  );
}

function DeltaIndicator({ delta }: { delta: number | null }) {
  if (delta === null) {
    return (
      <span className="text-[11px] text-slate-400 dark:text-[#B8D6CD]/65">
        لا توجد مقارنة سابقة
      </span>
    );
  }
  const positive = delta >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
      }`}
    >
      {positive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {positive ? '+' : ''}
      {delta}%
    </span>
  );
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  org,
  actorName = 'المدير',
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
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const reduced = Boolean(useReducedMotion());
  const { isFirstVisit } = useSectionMotion();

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

  // Smooth SVG Area Chart geometry
  const trendChart = useMemo(() => {
    const pts = data.salesTrend;
    if (pts.length === 0) return null;
    const width = 560;
    const height = 180;
    const padX = 16;
    const padY = 18;
    const maxVal = Math.max(1, ...pts.map((p) => Math.max(p.sales, p.profit, 0)));
    const coords = pts.map((p, idx) => {
      const x =
        pts.length === 1
          ? width / 2
          : padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const ySales = height - padY - (Math.max(0, p.sales) / maxVal) * (height - padY * 2);
      const yProfit = height - padY - (Math.max(0, p.profit) / maxVal) * (height - padY * 2);
      return { x, ySales, yProfit, point: p };
    });

    const buildSmoothPath = (arr: Array<{ x: number; y: number }>) => {
      if (arr.length === 1) return `M ${arr[0].x} ${arr[0].y}`;
      let d = `M ${arr[0].x} ${arr[0].y}`;
      for (let i = 0; i < arr.length - 1; i++) {
        const curr = arr[i];
        const next = arr[i + 1];
        const midX = (curr.x + next.x) / 2;
        d += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
      }
      return d;
    };

    const salesLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.ySales })));
    const salesArea = `${salesLine} L ${coords[coords.length - 1].x} ${height - padY} L ${coords[0].x} ${height - padY} Z`;
    const profitLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.yProfit })));

    return { width, height, padY, coords, salesLine, salesArea, profitLine };
  }, [data.salesTrend]);

  // Donut breakdown: prefer paymentBreakdown if available, fallback to branchComparison with sales > 0
  const donutItems = useMemo(() => {
    if (data.paymentBreakdown.length > 0) {
      return data.paymentBreakdown.map((p, idx) => ({
        label: p.methodName,
        value: p.amount,
        pct: p.pct,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }));
    }
    const activeBranches = data.branchComparison.filter((b) => b.sales > 0);
    const total = activeBranches.reduce((s, b) => s + b.sales, 0);
    return activeBranches.map((b, idx) => ({
      label: b.branchName,
      value: b.sales,
      pct: total > 0 ? Math.round((b.sales / total) * 100) : 0,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    }));
  }, [data.paymentBreakdown, data.branchComparison]);

  const todayFormatted = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  const kpiHeroCards = [
    {
      title: lang === 'ar' ? 'مبيعات الفترة المختارة' : 'Filtered Sales',
      rawValue: data.filteredSales,
      delta: data.salesDeltaPct,
      sub: `${data.filteredInvoicesCount} فاتورة · اليوم ${formatMoney(data.todaySales, displayCurrency, lang)}`,
      icon: DollarSign,
      iconBg: 'from-emerald-400 via-[#1CA88A] to-[#0F6B5B]',
    },
    {
      title: lang === 'ar' ? 'صافي الربح الفعلي' : 'Net Profit',
      rawValue: data.netProfit,
      delta: data.profitDeltaPct,
      sub: `مجمل الربح: ${formatMoney(data.grossProfit, displayCurrency, lang)}`,
      icon: TrendingUp,
      iconBg: data.netProfit >= 0 ? 'from-sky-400 via-sky-500 to-blue-700' : 'from-red-500 to-rose-700',
    },
    {
      title: lang === 'ar' ? 'قيمة المخزون بالتكلفة' : 'Inventory Value',
      rawValue: data.inventoryValue,
      delta: null as number | null,
      sub: `${data.activeProductsCount} منتج نشط · ${data.lowStockAlerts.length} تنبيه نقص`,
      icon: Boxes,
      iconBg: 'from-violet-400 via-violet-500 to-purple-700',
    },
    {
      title: lang === 'ar' ? 'الذمم والمصروفات' : 'Receivables & Expenses',
      rawValue: data.totalExpenses,
      delta: data.expensesDeltaPct,
      sub: `ذمم العملاء: ${formatMoney(data.customerReceivables, displayCurrency, lang)}`,
      icon: Wallet,
      iconBg: 'from-rose-400 via-rose-500 to-red-700',
    },
  ];

  const currencyOptions =
    currencies.length > 0
      ? currencies.map((c) => ({ value: c.code, label: `${c.code} (${c.symbol})` }))
      : [{ value: org.baseCurrency, label: org.baseCurrency }];

  const activeHoverPoint =
    hoveredTrendIdx !== null && trendChart?.coords[hoveredTrendIdx]
      ? trendChart.coords[hoveredTrendIdx]
      : null;

  return (
    <div className="space-y-6">
      <MotionStaggerGrid className="space-y-4">
      {/* V35 Executive Welcome Header + Quick Actions */}
      <MotionStaggerItem>
        <section className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-[#B8D6CD]">
            <span>{org.name}</span>
            <span aria-hidden="true">·</span>
            <span>{todayFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>{isOnline ? 'متصل بالسحابة' : 'وضع عدم الاتصال'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-balance">
            {lang === 'ar' ? `مرحباً بك، ${actorName}` : `Welcome back, ${actorName}`}
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
            ملخص الأداء الفعلي المحسوب مباشرة من مبيعات ومخزون وحسابات المنشأة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MotionButton
            type="button"
            onClick={() => onNavigate('pos')}
            className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold hover:brightness-110 transition-colors flex items-center gap-2 whitespace-nowrap shadow-sm"
          >
            <ShoppingCart className="w-4 h-4" />
            فتح نقطة البيع
          </MotionButton>
          <MotionButton
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-2 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/65 dark:bg-white/[0.05] text-xs font-semibold hover:bg-white dark:hover:bg-[#0F6B5B]/30 transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <FileSpreadsheet className={`w-4 h-4 ${SECTION_ICON_COLORS.reports.iconText}`} />
            تصدير التقارير
          </MotionButton>
          <MotionButton
            type="button"
            onClick={onSyncNow}
            className="px-3.5 py-2 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/65 dark:bg-white/[0.05] text-xs font-medium hover:bg-white dark:hover:bg-[#0F6B5B]/30 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${UTILITY_ICON_COLORS.sync.iconText}`} />
            مزامنة ({data.pendingTransactionsCount})
          </MotionButton>
        </div>
      </section>
      </MotionStaggerItem>

      {/* Filter Bar */}
      <MotionStaggerItem>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/75 dark:bg-[#0F3D36]/80 border border-emerald-900/12 dark:border-[#7FE0C7]/15 text-xs">
          {(
            [
              { id: 'today', label: 'اليوم' },
              { id: 'yesterday', label: 'أمس' },
              { id: 'week', label: 'هذا الأسبوع' },
              { id: 'month', label: 'هذا الشهر' },
              { id: 'custom', label: 'مخصص' },
            ] as Array<{ id: DateFilterPreset; label: string }>
          ).map((f) => {
            const active = preset === f.id;
            return (
              <motion.button
                key={f.id}
                type="button"
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={() => setPreset(f.id)}
                className={`relative px-3.5 py-1.5 rounded-xl font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : 'text-slate-700 dark:text-[#B8D6CD] hover:text-[#0B1D17] dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dashboard-preset-pill"
                    transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm pointer-events-none"
                  />
                )}
                <span className="relative z-10">{f.label}</span>
              </motion.button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="من تاريخ"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white dark:bg-[#0F3D36] px-2.5 py-1.5 text-xs"
              />
              <input
                type="date"
                aria-label="إلى تاريخ"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white dark:bg-[#0F3D36] px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          <GlassDropdown
            ariaLabel="عملة العرض"
            value={displayCurrency}
            options={currencyOptions}
            onChange={setDisplayCurrency}
          />
        </div>
      </div>
      </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* V35 Hero KPI Cards (Reference Frosted Mint Wave + Colored iOS Glass Icons) */}
      <MotionStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiHeroCards.map((card) => {
          const Icon = card.icon;
          return (
            <MotionStaggerItem
              key={card.title}
              hoverLift
              className="glass-kpi-card rounded-[22px] p-5 flex flex-col justify-between gap-3 transition-shadow duration-200 hover:shadow-lg"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-600 dark:text-[#B8D6CD] truncate">
                    {card.title}
                  </p>
                  <p className="text-2xl font-bold tabular-nums mt-1.5 truncate">
                    <AnimatedNumber
                      value={card.rawValue}
                      formatter={(val) => formatMoney(val, displayCurrency, lang)}
                    />
                  </p>
                </div>
                <div
                  className={`w-11 h-11 rounded-[14px] ios-glass-icon-active bg-gradient-to-br ${card.iconBg} text-white flex items-center justify-center shrink-0`}
                >
                  <Icon className="w-5 h-5 relative z-10" />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-900/10 dark:border-[#7FE0C7]/15">
                <DeltaIndicator delta={card.delta} />
                <span className="text-[11px] text-slate-600 dark:text-[#B8D6CD] truncate">
                  {card.sub}
                </span>
              </div>
            </MotionStaggerItem>
          );
        })}
      </MotionStaggerGrid>

      {/* Secondary Real Financial & Health Strip */}
      <MotionStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 transition-shadow duration-200 hover:shadow-md">
          <CircularGauge
            pct={data.inventoryHealthPct}
            color="#10B981"
            label="سلامة المخزون"
            sublabel={
              data.activeProductsCount > 0
                ? `${data.activeProductsCount - data.lowStockAlerts.length} من ${data.activeProductsCount} فوق الحد`
                : 'لا توجد منتجات بعد'
            }
          />
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 transition-shadow duration-200 hover:shadow-md">
          <CircularGauge
            pct={data.collectionRatePct}
            color="#0284C7"
            label="نسبة التحصيل النقدي"
            sublabel={`مبيعات الشهر: ${formatMoney(data.monthlySales, displayCurrency, lang)}`}
          />
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 transition-shadow duration-200 hover:shadow-md">
          <div>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">مستحقات الموردين</p>
            <p className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              <AnimatedNumber
                value={data.supplierLiabilities}
                formatter={(val) => formatMoney(val, displayCurrency, lang)}
              />
            </p>
          </div>
          <div className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.accounting.glassTint} ${SECTION_ICON_COLORS.accounting.iconText} flex items-center justify-center shrink-0`}>
            <CreditCard className="w-5 h-5 relative z-10" />
          </div>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 transition-shadow duration-200 hover:shadow-md">
          <div>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">البنية النشطة</p>
            <p className="text-lg font-bold tabular-nums mt-0.5">
              {data.activeStoresCount} متجر · {data.activeBranchesCount} فرع
            </p>
          </div>
          <div className={`w-10 h-10 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.stores.glassTint} ${SECTION_ICON_COLORS.stores.iconText} flex items-center justify-center shrink-0`}>
            <Building2 className="w-5 h-5 relative z-10" />
          </div>
        </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* V35 Smooth Area Chart + Donut Distribution */}
      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionStaggerItem className="lg:col-span-7">
        <section className="glass-panel rounded-3xl p-5 space-y-4 h-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${UTILITY_ICON_COLORS.chart.glassTint} ${UTILITY_ICON_COLORS.chart.iconText} flex items-center justify-center shrink-0`}>
                <TrendingUp className="w-4 h-4 relative z-10" />
              </span>
              <div>
                <h2 className="text-base font-bold">أداء المبيعات والأرباح</h2>
                <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
                  تدفق الإيرادات وصافي الربح اليومي في الفترة المحددة
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1CA88A]" />
                المبيعات
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0F6B5B] dark:bg-[#7FE0C7]" />
                الربح
              </span>
            </div>
          </div>

          {!trendChart ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-[#B8D6CD]">
                لا توجد مبيعات مسجلة في الفترة المختارة بعد.
              </p>
              <MotionButton
                type="button"
                onClick={() => onNavigate('pos')}
                className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold"
              >
                بدء أول فاتورة في نقطة البيع
              </MotionButton>
            </div>
          ) : (
            <div className="space-y-3">
              <AnimatePresence>
                {activeHoverPoint && (
                  <motion.div
                    variants={buildDropdownVariants(reduced)}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#1CA88A]/12 text-xs"
                  >
                    <span className="font-mono-tabular font-semibold">{activeHoverPoint.point.date}</span>
                    <span className="tabular-nums">
                      المبيعات: <strong>{formatMoney(activeHoverPoint.point.sales, displayCurrency, lang)}</strong> · الربح:{' '}
                      <strong className="text-[#0F6B5B] dark:text-[#7FE0C7]">
                        {formatMoney(activeHoverPoint.point.profit, displayCurrency, lang)}
                      </strong>
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
              <svg
                viewBox={`0 0 ${trendChart.width} ${trendChart.height}`}
                className="w-full h-48 overflow-visible"
                role="img"
                aria-label="رسم بياني لمنحنى المبيعات والأرباح"
              >
                <defs>
                  <linearGradient id="dashSalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1CA88A" stopOpacity="0.42" />
                    <stop offset="100%" stopColor="#7FE0C7" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line
                  x1="16"
                  y1={trendChart.height - trendChart.padY}
                  x2={trendChart.width - 16}
                  y2={trendChart.height - trendChart.padY}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeDasharray="4 4"
                />
                <motion.path
                  d={trendChart.salesArea}
                  fill="url(#dashSalesAreaGrad)"
                  initial={reduced || !isFirstVisit ? { opacity: 1 } : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduced || !isFirstVisit ? 0.01 : 0.35, delay: reduced || !isFirstVisit ? 0 : 0.1 }}
                />
                <motion.path
                  d={trendChart.salesLine}
                  fill="none"
                  stroke="#1CA88A"
                  strokeWidth="3"
                  strokeLinecap="round"
                  initial={reduced || !isFirstVisit ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.6 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: reduced || !isFirstVisit ? 0.01 : 0.48, ease: MOTION_EASE }}
                />
                <motion.path
                  d={trendChart.profitLine}
                  fill="none"
                  className="stroke-[#0F6B5B] dark:stroke-[#7FE0C7]"
                  strokeWidth="2.25"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  initial={reduced || !isFirstVisit ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.45 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: reduced || !isFirstVisit ? 0.01 : 0.5, delay: reduced || !isFirstVisit ? 0 : 0.06, ease: MOTION_EASE }}
                />
                {trendChart.coords.map((c, idx) => (
                  <g
                    key={c.point.date}
                    onMouseEnter={() => setHoveredTrendIdx(idx)}
                    onMouseLeave={() => setHoveredTrendIdx(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={c.x}
                      cy={c.ySales}
                      r={hoveredTrendIdx === idx ? 6 : 4}
                      fill="#1CA88A"
                      stroke="#ffffff"
                      strokeWidth="2"
                      className="transition-all duration-150"
                    />
                    <text
                      x={c.x}
                      y={trendChart.height - 2}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono-tabular"
                    >
                      {c.point.date.slice(5)}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>
        </MotionStaggerItem>

        {/* Donut Chart + Branch Performance Cards */}
        <MotionStaggerItem className="lg:col-span-5">
        <section className="glass-panel rounded-3xl p-5 space-y-4 h-full">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
                <PieChart className="w-4 h-4 relative z-10" />
              </span>
              <h2 className="text-base font-bold">
                {data.paymentBreakdown.length > 0 ? 'توزيع التحصيل حسب طرق الدفع' : 'مقارنة مبيعات الفروع'}
              </h2>
            </div>
            <span className="text-xs text-slate-600 dark:text-[#B8D6CD]">
              {data.filteredInvoicesCount} فاتورة
            </span>
          </div>

          {donutItems.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-[#B8D6CD] py-10 text-center">
              ستظهر هنا النسب البيانية فور تسجيل أول فاتورة مبيعات.
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 120 120" className="w-36 h-36 -rotate-90">
                  {(() => {
                    const radius = 44;
                    const circumference = 2 * Math.PI * radius;
                    let cumulative = 0;
                    return donutItems.map((item, idx) => {
                      const dash = (item.pct / 100) * circumference;
                      const el = (
                        <motion.circle
                          key={item.label}
                          cx="60"
                          cy="60"
                          r={radius}
                          fill="none"
                          stroke={item.color}
                          strokeWidth="14"
                          strokeDashoffset={-cumulative}
                          initial={
                            reduced || !isFirstVisit
                              ? { strokeDasharray: `${dash} ${circumference}`, opacity: 1 }
                              : { strokeDasharray: `0 ${circumference}`, opacity: 0.4 }
                          }
                          animate={{ strokeDasharray: `${dash} ${circumference}`, opacity: 1 }}
                          transition={{
                            duration: reduced || !isFirstVisit ? 0.01 : 0.42,
                            delay: reduced || !isFirstVisit ? 0 : 0.06 + idx * 0.04,
                            ease: MOTION_EASE,
                          }}
                        />
                      );
                      cumulative += dash;
                      return el;
                    });
                  })()}
                </svg>
                <div className="absolute text-center">
                  <p className="text-[10px] text-slate-600 dark:text-[#B8D6CD]">الإجمالي</p>
                  <p className="text-xs font-bold tabular-nums">
                    <AnimatedNumber
                      value={data.filteredSales}
                      formatter={(val) => formatMoney(val, displayCurrency, lang)}
                    />
                  </p>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {donutItems.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="tabular-nums font-semibold shrink-0">
                      {item.pct}% · {formatMoney(item.value, displayCurrency, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.branchComparison.length > 0 && (
            <div className="pt-3 border-t border-emerald-900/10 dark:border-[#7FE0C7]/15 space-y-2.5">
              <p className="text-xs font-semibold text-slate-600 dark:text-[#B8D6CD]">أداء الفروع</p>
              {data.branchComparison.map((b, idx) => {
                const maxBranch = Math.max(1, ...data.branchComparison.map((x) => x.sales));
                const ratio = Math.min(1, Math.max(0, b.sales / maxBranch));
                return (
                  <div key={b.branchId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{b.branchName}</span>
                      <span className="tabular-nums">
                        {formatMoney(b.sales, displayCurrency, lang)} · {b.invoicesCount} فاتورة
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-emerald-950/10 dark:bg-white/10 overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-l from-[#0F6B5B] via-[#1CA88A] to-[#7FE0C7] rounded-full"
                        initial={reduced || !isFirstVisit ? { scaleX: ratio } : { scaleX: 0 }}
                        animate={{ scaleX: ratio }}
                        style={{ transformOrigin: lang === 'ar' ? 'right center' : 'left center' }}
                        transition={{
                          duration: reduced || !isFirstVisit ? 0.01 : 0.38,
                          delay: reduced || !isFirstVisit ? 0 : 0.08 + idx * 0.03,
                          ease: MOTION_EASE,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* Bottom Widgets: Best Selling, Low Stock, Recent Invoices, Cash Diffs */}
      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MotionStaggerItem>
        <section className="glass-panel rounded-3xl p-5 space-y-4 h-full">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${UTILITY_ICON_COLORS.trophy.glassTint} ${UTILITY_ICON_COLORS.trophy.iconText} flex items-center justify-center shrink-0`}>
                <Award className="w-4 h-4 relative z-10" />
              </span>
              <h2 className="text-base font-bold">الأكثر مبيعاً وتنبيهات النقص</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
            >
              إدارة المخزون
            </button>
          </div>
          {data.bestSellingProducts.length === 0 && data.lowStockAlerts.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-[#B8D6CD]">
              ستظهر هنا المنتجات الأكثر مبيعاً وتنبيهات الحد الأدنى فور إضافة المنتجات والمبيعات.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-amber-600 dark:text-amber-300 mb-2 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" />
                  الأكثر مبيعاً
                </p>
                {data.bestSellingProducts.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد مبيعات بعد</p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {(() => {
                      const maxQty = Math.max(1, ...data.bestSellingProducts.map((x) => x.qtySold));
                      return data.bestSellingProducts.map((p, idx) => {
                        const ratio = Math.min(1, Math.max(0.12, p.qtySold / maxQty));
                        return (
                          <li key={p.productId} className="space-y-1">
                            <div className="flex justify-between gap-2">
                              <span className="truncate font-medium">{p.name}</span>
                              <span className="tabular-nums font-semibold text-[#0F6B5B] dark:text-[#7FE0C7]">{p.qtySold} وحدة</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-emerald-950/10 dark:bg-white/10 overflow-hidden">
                              <motion.div
                                className="h-full rounded-full bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A]"
                                initial={reduced || !isFirstVisit ? { scaleX: ratio } : { scaleX: 0 }}
                                animate={{ scaleX: ratio }}
                                style={{ transformOrigin: lang === 'ar' ? 'right center' : 'left center' }}
                                transition={{
                                  duration: reduced || !isFirstVisit ? 0.01 : 0.38,
                                  delay: reduced || !isFirstVisit ? 0 : 0.06 + idx * 0.03,
                                  ease: MOTION_EASE,
                                }}
                              />
                            </div>
                          </li>
                        );
                      });
                    })()}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-2 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5" />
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
        </MotionStaggerItem>

        <MotionStaggerItem>
        <section className="glass-panel rounded-3xl p-5 space-y-4 h-full">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.suppliers.glassTint} ${SECTION_ICON_COLORS.suppliers.iconText} flex items-center justify-center shrink-0`}>
                <Receipt className="w-4 h-4 relative z-10" />
              </span>
              <h2 className="text-base font-bold">أحدث الفواتير وفروقات الصندوق</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs text-[#0F6B5B] dark:text-[#7FE0C7] hover:underline"
            >
              سجل الفواتير
            </button>
          </div>
          {data.recentInvoices.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-[#B8D6CD]">
              لا توجد فواتير مسجلة حتى الآن.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-emerald-900/12 dark:border-[#7FE0C7]/15 text-slate-600 dark:text-[#B8D6CD]">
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
        </MotionStaggerItem>
      </MotionStaggerGrid>
    </div>
  );
};
