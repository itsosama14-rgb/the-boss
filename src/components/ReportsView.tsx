import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BarChart3, Download, Printer } from 'lucide-react';
import type {
  AppLang,
  Branch,
  CashSession,
  Customer,
  ExpenseRecord,
  Organization,
  PaymentRecord,
  Product,
  Purchase,
  ReturnRecord,
  Sale,
  StockLevel,
  StockMovement,
  Supplier,
} from '../types/manager';
import { computeFinancialSummary } from '../utils/accountingLogic';
import { formatMoney } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import {
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

export type ReportKind =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'annual_sales'
  | 'profit_loss'
  | 'expenses'
  | 'purchases'
  | 'product_performance'
  | 'inventory_valuation'
  | 'low_stock'
  | 'stock_movements'
  | 'customer_debts'
  | 'supplier_debts'
  | 'employee_performance'
  | 'branch_comparison'
  | 'payment_methods'
  | 'cash_sessions';

const REPORT_TYPES: Array<{ id: ReportKind; label: string }> = [
  { id: 'daily_sales', label: 'المبيعات اليومية' },
  { id: 'weekly_sales', label: 'المبيعات الأسبوعية' },
  { id: 'monthly_sales', label: 'المبيعات الشهرية' },
  { id: 'annual_sales', label: 'المبيعات السنوية' },
  { id: 'profit_loss', label: 'الأرباح والخسائر P&L' },
  { id: 'expenses', label: 'تقرير المصروفات' },
  { id: 'purchases', label: 'تقرير المشتريات' },
  { id: 'product_performance', label: 'أداء المنتجات' },
  { id: 'inventory_valuation', label: 'تقييم المخزون' },
  { id: 'low_stock', label: 'نقص المخزون' },
  { id: 'stock_movements', label: 'حركات المخزون' },
  { id: 'customer_debts', label: 'ديون العملاء' },
  { id: 'supplier_debts', label: 'مستحقات الموردين' },
  { id: 'employee_performance', label: 'أداء الموظفين' },
  { id: 'branch_comparison', label: 'مقارنة الفروع' },
  { id: 'payment_methods', label: 'طرق الدفع' },
  { id: 'cash_sessions', label: 'إغلاق الصناديق' },
];

interface ReportsViewProps {
  org: Organization;
  lang: AppLang;
  branches: Branch[];
  products: Product[];
  stockLevels: StockLevel[];
  stockMovements: StockMovement[];
  sales: Sale[];
  returns: ReturnRecord[];
  purchases: Purchase[];
  expenses: ExpenseRecord[];
  payments: PaymentRecord[];
  customers: Customer[];
  suppliers: Supplier[];
  cashSessions: CashSession[];
  selectedStoreId: string;
  selectedBranchId: string;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  org,
  lang,
  branches,
  products,
  stockLevels,
  stockMovements,
  sales,
  returns,
  purchases,
  expenses,
  payments,
  customers,
  suppliers,
  cashSessions,
  selectedStoreId,
  selectedBranchId,
}) => {
  const [reportKind, setReportKind] = useState<ReportKind>('profit_loss');
  const reduced = Boolean(useReducedMotion());

  const scopedSales = useMemo(
    () =>
      sales.filter(
        (s) =>
          s.status !== 'voided' &&
          (!selectedStoreId || s.storeId === selectedStoreId) &&
          (!selectedBranchId || s.branchId === selectedBranchId),
      ),
    [sales, selectedStoreId, selectedBranchId],
  );

  const reportData = useMemo((): { columns: string[]; rows: Array<Array<string | number>> } => {
    const now = Date.now();
    const filterByDays = (days: number) =>
      scopedSales.filter((s) => now - Date.parse(s.soldAt) <= days * 24 * 60 * 60 * 1000);

    switch (reportKind) {
      case 'daily_sales':
      case 'weekly_sales':
      case 'monthly_sales':
      case 'annual_sales': {
        const days =
          reportKind === 'daily_sales' ? 1 : reportKind === 'weekly_sales' ? 7 : reportKind === 'monthly_sales' ? 30 : 365;
        return {
          columns: ['الفاتورة', 'التاريخ', 'العميل', 'الكاشير', 'الإجمالي', 'التكلفة', 'الربح التقديري'],
          rows: filterByDays(days).map((s) => [
            s.invoiceNumber,
            s.soldAt.slice(0, 16).replace('T', ' '),
            s.customerName || 'نقدي',
            s.employeeName,
            formatMoney(s.totalBase, org.baseCurrency, lang),
            formatMoney(s.cogsBase, org.baseCurrency, lang),
            formatMoney(s.totalBase - s.cogsBase, org.baseCurrency, lang),
          ]),
        };
      }
      case 'profit_loss': {
        const fin = computeFinancialSummary({
          sales: scopedSales,
          returns,
          payments,
          expenses,
          purchases,
          customers,
          suppliers,
        });
        return {
          columns: ['البند المالي', 'القيمة'],
          rows: [
            ['إجمالي المبيعات', formatMoney(fin.totalSales, org.baseCurrency, lang)],
            ['الخصومات الممنوحة', formatMoney(fin.discountsTotal, org.baseCurrency, lang)],
            ['مرتجعات المبيعات', formatMoney(fin.returnsTotal, org.baseCurrency, lang)],
            ['صافي المبيعات', formatMoney(fin.netSales, org.baseCurrency, lang)],
            ['تكلفة البضاعة المباعة (COGS)', formatMoney(fin.costOfGoodsSold, org.baseCurrency, lang)],
            ['مجمل الربح', formatMoney(fin.grossProfit, org.baseCurrency, lang)],
            ['المصروفات التشغيلية', formatMoney(fin.operatingExpenses, org.baseCurrency, lang)],
            ['صافي الربح النهائي', formatMoney(fin.netProfit, org.baseCurrency, lang)],
          ],
        };
      }
      case 'expenses':
        return {
          columns: ['التاريخ', 'البيان', 'التصنيف', 'الموظف', 'المبلغ'],
          rows: expenses.map((e) => [
            e.spentAt.slice(0, 10),
            e.title,
            e.category,
            e.employeeName,
            formatMoney(e.amountBase, org.baseCurrency, lang),
          ]),
        };
      case 'purchases':
        return {
          columns: ['الفاتورة', 'التاريخ', 'المورد', 'الحالة', 'الإجمالي', 'المتبقي'],
          rows: purchases.map((p) => [
            p.invoiceNumber,
            p.purchasedAt.slice(0, 10),
            p.supplierName,
            p.status,
            formatMoney(p.totalBase, org.baseCurrency, lang),
            formatMoney(p.remainingDebt, org.baseCurrency, lang),
          ]),
        };
      case 'product_performance': {
        const map = new Map<string, { name: string; qty: number; rev: number; profit: number }>();
        for (const s of scopedSales) {
          for (const it of s.items) {
            const cur = map.get(it.productId) || { name: it.productName, qty: 0, rev: 0, profit: 0 };
            cur.qty += it.quantity;
            cur.rev += it.lineTotal * s.exchangeRate;
            cur.profit += (it.lineTotal - it.unitCost * it.quantity) * s.exchangeRate;
            map.set(it.productId, cur);
          }
        }
        return {
          columns: ['المنتج', 'الكمية المباعة', 'الإيرادات', 'الربح'],
          rows: [...map.values()]
            .sort((a, b) => b.qty - a.qty)
            .map((r) => [
              r.name,
              r.qty,
              formatMoney(r.rev, org.baseCurrency, lang),
              formatMoney(r.profit, org.baseCurrency, lang),
            ]),
        };
      }
      case 'inventory_valuation':
        return {
          columns: ['المنتج', 'الرصيد', 'قيمة التكلفة', 'قيمة البيع'],
          rows: products.map((p) => {
            const qty = stockLevels.filter((l) => l.productId === p.id).reduce((s, l) => s + l.quantity, 0);
            return [
              p.name,
              qty,
              formatMoney(qty * p.purchaseCost, org.baseCurrency, lang),
              formatMoney(qty * p.retailPrice, org.baseCurrency, lang),
            ];
          }),
        };
      case 'low_stock':
        return {
          columns: ['المنتج', 'الرصيد الحالي', 'الحد الأدنى'],
          rows: products
            .map((p) => ({
              p,
              qty: stockLevels.filter((l) => l.productId === p.id).reduce((s, l) => s + l.quantity, 0),
            }))
            .filter((x) => x.qty <= x.p.minStock)
            .map((x) => [x.p.name, x.qty, x.p.minStock]),
        };
      case 'stock_movements':
        return {
          columns: ['التاريخ', 'المنتج', 'النوع', 'التغير', 'السبب', 'الموظف'],
          rows: stockMovements.slice(0, 100).map((m) => [
            m.occurredAt.slice(0, 16).replace('T', ' '),
            m.productName,
            m.movementType,
            m.quantityDelta,
            m.reason,
            m.employeeName,
          ]),
        };
      case 'customer_debts':
        return {
          columns: ['العميل', 'الهاتف', 'الدين الحالي', 'الحد الائتماني'],
          rows: customers
            .filter((c) => c.debtBalance > 0)
            .map((c) => [
              c.name,
              c.phone,
              formatMoney(c.debtBalance, org.baseCurrency, lang),
              formatMoney(c.creditLimit, org.baseCurrency, lang),
            ]),
        };
      case 'supplier_debts':
        return {
          columns: ['المورد', 'الهاتف', 'المستحقات'],
          rows: suppliers
            .filter((s) => s.balance > 0)
            .map((s) => [s.name, s.phone, formatMoney(s.balance, org.baseCurrency, lang)]),
        };
      case 'employee_performance': {
        const empMap = new Map<string, { name: string; count: number; total: number }>();
        for (const s of scopedSales) {
          const cur = empMap.get(s.employeeId) || { name: s.employeeName, count: 0, total: 0 };
          cur.count += 1;
          cur.total += s.totalBase;
          empMap.set(s.employeeId, cur);
        }
        return {
          columns: ['الموظف', 'عدد الفواتير', 'إجمالي المبيعات'],
          rows: [...empMap.values()].map((e) => [e.name, e.count, formatMoney(e.total, org.baseCurrency, lang)]),
        };
      }
      case 'branch_comparison':
        return {
          columns: ['الفرع', 'عدد الفواتير', 'إجمالي المبيعات'],
          rows: branches.map((b) => {
            const bs = scopedSales.filter((s) => s.branchId === b.id);
            return [
              b.name,
              bs.length,
              formatMoney(bs.reduce((s, x) => s + x.totalBase, 0), org.baseCurrency, lang),
            ];
          }),
        };
      case 'payment_methods': {
        const pmMap = new Map<string, { name: string; total: number }>();
        for (const s of scopedSales) {
          for (const p of s.payments) {
            const cur = pmMap.get(p.methodType) || { name: p.methodName, total: 0 };
            cur.total += p.amount * s.exchangeRate;
            pmMap.set(p.methodType, cur);
          }
        }
        return {
          columns: ['طريقة الدفع', 'الإجمالي'],
          rows: [...pmMap.values()].map((m) => [m.name, formatMoney(m.total, org.baseCurrency, lang)]),
        };
      }
      case 'cash_sessions':
        return {
          columns: ['الكاشير', 'البداية', 'المتوقع', 'الفعلي', 'الفرق', 'الحالة'],
          rows: cashSessions.map((cs) => [
            cs.cashierName,
            formatMoney(cs.openingBalance, org.baseCurrency, lang),
            formatMoney(cs.expectedClosingBalance, org.baseCurrency, lang),
            cs.actualClosingBalance !== undefined ? formatMoney(cs.actualClosingBalance, org.baseCurrency, lang) : '-',
            cs.difference !== undefined ? formatMoney(cs.difference, org.baseCurrency, lang) : '-',
            cs.status === 'open' ? 'مفتوح' : 'مغلق',
          ]),
        };
    }
  }, [
    reportKind,
    scopedSales,
    returns,
    payments,
    expenses,
    purchases,
    customers,
    suppliers,
    products,
    stockLevels,
    stockMovements,
    branches,
    cashSessions,
    org.baseCurrency,
    lang,
  ]);

  const handleExportCsv = () => {
    const csvLines = [
      reportData.columns.join(','),
      ...reportData.rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report_${reportKind}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.reports.glassTint} ${SECTION_ICON_COLORS.reports.iconText} flex items-center justify-center shrink-0`}>
            <BarChart3 className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">مركز التقارير والتحليلات (17 تقريراً)</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              بيانات حقيقية 100% من سجلات المنشأة مع دعم الطباعة PDF وتصدير Excel / CSV
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MotionButton
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition-colors"
          >
            <Download className="w-4 h-4" />
            تصدير Excel / CSV
          </MotionButton>
          <MotionButton
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity"
          >
            <Printer className="w-4 h-4" />
            طباعة / PDF
          </MotionButton>
        </div>
      </div>

      {/* 17 Report Selector Grid & Active Report */}
      <MotionStaggerGrid className="space-y-6">
        <MotionStaggerItem className="flex flex-wrap gap-1.5 no-print">
        {REPORT_TYPES.map((rt) => {
          const active = reportKind === rt.id;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => setReportKind(rt.id)}
              className={`relative px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                active
                  ? 'text-white'
                  : 'glass-panel text-slate-700 dark:text-[#B8D6CD] hover:border-[#1CA88A]/45'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="report-kind-pill"
                  transition={MOTION_SPRING}
                  className="absolute inset-0 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm"
                />
              )}
              <span className="relative z-10">{rt.label}</span>
            </button>
          );
        })}
        </MotionStaggerItem>

        <MotionStaggerItem>
          <motion.div
            key={reportKind}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
            className="glass-panel rounded-2xl p-5 overflow-x-auto"
          >
          <h2 className="text-base font-bold mb-4">
            {REPORT_TYPES.find((r) => r.id === reportKind)?.label} — {org.name}
          </h2>
          {reportData.rows.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا توجد بيانات مسجلة لهذا التقرير حتى الآن.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  {reportData.columns.map((c, i) => (
                    <th key={i} className="py-2 text-right font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reportData.rows.map((row, idx) => (
                  <tr key={idx} className="border-b border-slate-100 dark:border-white/5">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2.5 text-xs tabular-nums">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </motion.div>
        </MotionStaggerItem>
      </MotionStaggerGrid>
    </div>
  );
};
