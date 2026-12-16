import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ExternalLink, Printer, Receipt, RotateCcw, Search, Wallet } from 'lucide-react';
import { commitAtomicBatchWrites, logAuditEvent, makeId } from '../services/firestoreService';
import type {
  AppLang,
  CashSession,
  Customer,
  Organization,
  ReturnRecord,
  Sale,
  StockLevel,
} from '../types/manager';
import { arabicMatch, formatMoney } from '../utils/i18n';
import { buildSaleReturnBundle } from '../utils/posLogic';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import { sanitizeExternalReceiptUrl } from '../utils/urlValidation';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionModal,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface SalesViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  sales: Sale[];
  returns: ReturnRecord[];
  customers: Customer[];
  stockLevels: StockLevel[];
  cashSessions: CashSession[];
  selectedStoreId: string;
  selectedBranchId: string;
  canReturn: boolean;
  onReload: () => Promise<void>;
}

export const SalesView: React.FC<SalesViewProps> = ({
  org,
  uid,
  actorName,
  lang,
  sales,
  returns,
  customers,
  stockLevels,
  cashSessions,
  selectedStoreId,
  selectedBranchId,
  canReturn,
  onReload,
}) => {
  const [tab, setTab] = useState<'invoices' | 'returns' | 'sessions'>('invoices');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewSale, setPreviewSale] = useState<Sale | null>(null);
  const [returnTarget, setReturnTarget] = useState<Sale | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'debt_credit' | 'bank'>('cash');
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  const filteredSales = useMemo(() => {
    return [...sales]
      .filter((s) => {
        if (selectedStoreId && s.storeId !== selectedStoreId) return false;
        if (selectedBranchId && s.branchId !== selectedBranchId) return false;
        if (searchQuery.trim()) {
          return (
            arabicMatch(s.invoiceNumber, searchQuery) ||
            arabicMatch(s.customerName || '', searchQuery) ||
            arabicMatch(s.employeeName, searchQuery)
          );
        }
        return true;
      })
      .sort((a, b) => b.soldAt.localeCompare(a.soldAt));
  }, [sales, selectedStoreId, selectedBranchId, searchQuery]);

  const levelsMap = useMemo(() => {
    const m = new Map<string, StockLevel>();
    for (const l of stockLevels) m.set(l.id, l);
    return m;
  }, [stockLevels]);

  const handleOpenReturn = (sale: Sale) => {
    setReturnTarget(sale);
    const map: Record<string, number> = {};
    sale.items.forEach((it) => {
      map[`${it.productId}_${it.variantId ?? ''}`] = it.quantity;
    });
    setReturnQtys(map);
    setReturnReason('');
    setRefundMethod(sale.debtAmount > 0 ? 'debt_credit' : 'cash');
  };

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setErrorMsg('');
    setStatusMsg('');
    setSaving(true);
    try {
      const itemsToReturn = returnTarget.items
        .map((it) => ({
          productId: it.productId,
          variantId: it.variantId,
          quantity: returnQtys[`${it.productId}_${it.variantId ?? ''}`] ?? 0,
        }))
        .filter((x) => x.quantity > 0);

      const activeSession = cashSessions.find(
        (cs) => cs.status === 'open' && cs.branchId === returnTarget.branchId,
      );
      const cust = customers.find((c) => c.id === returnTarget.customerId);

      const res = buildSaleReturnBundle({
        returnId: makeId('ret'),
        returnNumber: `RET-${Date.now().toString().slice(-6)}`,
        sale: returnTarget,
        returnItems: itemsToReturn,
        refundMethod,
        reason: returnReason,
        employeeId: uid,
        employeeName: actorName,
        stockLevelsMap: levelsMap,
        customer: cust,
        cashSession: activeSession,
      });

      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'returns', id: res.returnRecord.id, data: res.returnRecord as unknown as Record<string, unknown>, isNew: true },
        { subcollection: 'sales', id: res.updatedSale.id, data: res.updatedSale as unknown as Record<string, unknown>, isNew: false },
        ...res.updatedLevels.map((lvl) => ({
          subcollection: 'stock_levels',
          id: lvl.id,
          data: lvl as unknown as Record<string, unknown>,
          isNew: !levelsMap.has(lvl.id),
        })),
        ...res.movements.map((mov) => ({
          subcollection: 'stock_movements',
          id: mov.id,
          data: mov as unknown as Record<string, unknown>,
          isNew: true,
        })),
      ];
      if (res.updatedCustomer) {
        ops.push({
          subcollection: 'customers',
          id: res.updatedCustomer.id,
          data: res.updatedCustomer as unknown as Record<string, unknown>,
          isNew: false,
        });
      }
      if (res.updatedCashSession) {
        ops.push({
          subcollection: 'cash_sessions',
          id: res.updatedCashSession.id,
          data: res.updatedCashSession as unknown as Record<string, unknown>,
          isNew: false,
        });
      }

      await commitAtomicBatchWrites(org.id, ops);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: 'معالجة مرتجع مبيعات',
        entityType: 'return',
        entityId: res.returnRecord.id,
        details: `مرتجع ${res.returnRecord.returnNumber} للفاتورة ${returnTarget.invoiceNumber} بقيمة ${res.returnRecord.totalRefund}`,
      });
      setReturnTarget(null);
      setStatusMsg(`تم اعتماد المرتجع ${res.returnRecord.returnNumber} وإعادة الكميات للمخزون.`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر معالجة المرتجع.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.sales.glassTint} ${SECTION_ICON_COLORS.sales.iconText} flex items-center justify-center shrink-0`}>
            <Receipt className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">{lang === 'ar' ? 'سجل المبيعات والمرتجعات والورديات' : 'Sales, Returns & Cash Sessions'}</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              استعراض وطباعة الفواتير، معالجة المرتجعات وإرجاع المخزون، ومراقبة إغلاق الصناديق
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0F3D36]/80">
          {(
            [
              { id: 'invoices', label: `الفواتير (${filteredSales.length})`, icon: Receipt },
              { id: 'returns', label: `المرتجعات (${returns.length})`, icon: RotateCcw },
              { id: 'sessions', label: `الورديات (${cashSessions.length})`, icon: Wallet },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                  active
                    ? 'text-white'
                    : 'text-slate-700 dark:text-[#B8D6CD] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sales-tab-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      {tab === 'invoices' && (
        <motion.div
          key="invoices"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
        >
          <MotionStaggerGrid className="space-y-4">
            <MotionStaggerItem className="relative max-w-md">
              <Search className="w-4 h-4 absolute top-2.5 right-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث برقم الفاتورة أو اسم العميل أو الكاشير..."
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-sm"
              />
            </MotionStaggerItem>

            <MotionStaggerItem className="glass-panel rounded-2xl p-5 overflow-x-auto">
            {filteredSales.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">لا توجد فواتير مبيعات مسجلة بعد.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                    <th className="py-2 text-right">الفاتورة</th>
                    <th className="py-2 text-right">التاريخ</th>
                    <th className="py-2 text-right">العميل</th>
                    <th className="py-2 text-right">الكاشير</th>
                    <th className="py-2 text-right">الإجمالي</th>
                    <th className="py-2 text-right">الحالة</th>
                    <th className="py-2 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-3 font-mono-tabular font-semibold">{s.invoiceNumber}</td>
                      <td className="py-3 text-xs font-mono-tabular">{s.soldAt.slice(0, 16).replace('T', ' ')}</td>
                      <td className="py-3 text-xs">{s.customerName || 'عميل نقدي'}</td>
                      <td className="py-3 text-xs">{s.employeeName}</td>
                      <td className="py-3 tabular-nums font-bold">{formatMoney(s.totalAmount, s.currency, lang)}</td>
                      <td className="py-3 text-xs space-y-0.5">
                        <div>
                          {s.status === 'returned'
                            ? 'مرتجع كامل'
                            : s.status === 'partial_return'
                              ? 'مرتجع جزئي'
                              : s.syncStatus === 'pending_sync'
                                ? 'بانتظار المزامنة'
                                : 'مكتملة'}
                        </div>
                        {s.payments.some((p) => p.pendingVerification) && (
                          <div className="text-[10px] font-semibold text-amber-500">حوالة بانتظار التأكيد</div>
                        )}
                      </td>
                      <td className="py-3 text-left">
                        <div className="flex items-center justify-end gap-2">
                          {s.payments
                            .map((p) => sanitizeExternalReceiptUrl(p.receiptUrl))
                            .filter((u): u is string => Boolean(u))
                            .slice(0, 1)
                            .map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 rounded-lg bg-[#1CA88A]/15 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                الوصل
                              </a>
                            ))}
                          <button
                            type="button"
                            onClick={() => setPreviewSale(s)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 text-xs flex items-center gap-1"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            معاينة
                          </button>
                          {canReturn && s.status !== 'returned' && s.status !== 'voided' && (
                            <button
                              type="button"
                              onClick={() => handleOpenReturn(s)}
                              className="px-2.5 py-1 rounded-lg border border-amber-500/40 text-amber-500 text-xs flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              مرتجع
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            </MotionStaggerItem>
          </MotionStaggerGrid>
        </motion.div>
      )}

      {tab === 'returns' && (
        <motion.div
          key="returns"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
          className="glass-panel rounded-2xl p-5 overflow-x-auto"
        >
          {returns.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا توجد مرتجعات مسجلة.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  <th className="py-2 text-right">رقم المرتجع</th>
                  <th className="py-2 text-right">المرجع</th>
                  <th className="py-2 text-right">القيمة</th>
                  <th className="py-2 text-right">السبب</th>
                  <th className="py-2 text-left">الموظف</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-mono-tabular font-semibold">{r.returnNumber}</td>
                    <td className="py-3 font-mono-tabular text-xs">{r.referenceNumber}</td>
                    <td className="py-3 tabular-nums font-bold text-red-500">
                      {formatMoney(r.totalRefund, r.currency, lang)}
                    </td>
                    <td className="py-3 text-xs">{r.reason}</td>
                    <td className="py-3 text-left text-xs">{r.employeeName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </motion.div>
      )}

      {tab === 'sessions' && (
        <motion.div
          key="sessions"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
          className="glass-panel rounded-2xl p-5 overflow-x-auto"
        >
          {cashSessions.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا توجد ورديات صندوق مسجلة بعد.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  <th className="py-2 text-right">الكاشير</th>
                  <th className="py-2 text-right">البداية</th>
                  <th className="py-2 text-right">المبيعات النقدية</th>
                  <th className="py-2 text-right">المتوقع</th>
                  <th className="py-2 text-right">الفعلي</th>
                  <th className="py-2 text-left">الفرق / الحالة</th>
                </tr>
              </thead>
              <tbody>
                {cashSessions.map((cs) => (
                  <tr key={cs.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-semibold">{cs.cashierName}</td>
                    <td className="py-3 tabular-nums text-xs">{formatMoney(cs.openingBalance, org.baseCurrency, lang)}</td>
                    <td className="py-3 tabular-nums text-xs">{formatMoney(cs.cashSalesTotal, org.baseCurrency, lang)}</td>
                    <td className="py-3 tabular-nums text-xs">{formatMoney(cs.expectedClosingBalance, org.baseCurrency, lang)}</td>
                    <td className="py-3 tabular-nums text-xs">
                      {cs.actualClosingBalance !== undefined
                        ? formatMoney(cs.actualClosingBalance, org.baseCurrency, lang)
                        : '-'}
                    </td>
                    <td className="py-3 text-left text-xs font-bold tabular-nums">
                      {cs.status === 'open' ? (
                        <span className="text-emerald-500">مفتوح</span>
                      ) : (
                        <span className={(cs.difference ?? 0) === 0 ? 'text-emerald-500' : 'text-red-500'}>
                          {formatMoney(cs.difference ?? 0, org.baseCurrency, lang)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </motion.div>
      )}

      {/* Return Modal */}
      <MotionModal
        isOpen={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        ariaLabel="معالجة مرتجع"
      >
        {returnTarget && (
          <form onSubmit={handleProcessReturn} className="glass-panel rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-bold">معالجة مرتجع للفاتورة {returnTarget.invoiceNumber}</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {returnTarget.items.map((it) => {
                const k = `${it.productId}_${it.variantId ?? ''}`;
                return (
                  <div key={k} className="flex items-center justify-between text-xs p-2 rounded-xl border border-slate-200 dark:border-white/10">
                    <span>{it.productName} (المباع: {it.quantity})</span>
                    <input
                      type="number"
                      min={0}
                      max={it.quantity}
                      value={returnQtys[k] ?? 0}
                      onChange={(e) => setReturnQtys((p) => ({ ...p, [k]: Number(e.target.value) }))}
                      className="w-20 rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1 tabular-nums"
                    />
                  </div>
                );
              })}
            </div>
            <select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as typeof refundMethod)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              <option value="cash">استرداد نقدي من الصندوق</option>
              <option value="debt_credit">خصم من ذمة / دين العميل</option>
              <option value="bank">استرداد عبر التحويل البنكي</option>
            </select>
            <input
              type="text"
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="سبب المرتجع (إلزامي) *"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-3 py-2 rounded-xl border text-xs">
                إلغاء
              </button>
              <MotionButton
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
              >
                {saving ? 'جارٍ المعالجة...' : 'تأكيد المرتجع'}
              </MotionButton>
            </div>
          </form>
        )}
      </MotionModal>

      {previewSale && (
        <InvoicePreviewModal
          isOpen={true}
          onClose={() => setPreviewSale(null)}
          sale={previewSale}
          org={org}
          customer={customers.find((c) => c.id === previewSale.customerId)}
          lang={lang}
        />
      )}
    </div>
  );
};
