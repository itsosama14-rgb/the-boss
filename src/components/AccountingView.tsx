import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Coins, ExternalLink, Link2, Scale, ShieldCheck, Wallet, XCircle } from 'lucide-react';
import { commitAtomicBatchWrites, logAuditEvent, makeId, saveOrgDoc } from '../services/firestoreService';
import type {
  AppLang,
  CurrencyConfig,
  Customer,
  ExpenseRecord,
  FinancialAccount,
  Organization,
  PaymentRecord,
  Purchase,
  ReturnRecord,
  Sale,
  Supplier,
} from '../types/manager';
import { computeFinancialSummary, verifyTransferPaymentRecord } from '../utils/accountingLogic';
import { CURRENCY_CATALOG, formatMoney } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { sanitizeExternalReceiptUrl } from '../utils/urlValidation';
import {
  AnimatedAlertBanner,
  AnimatedNumber,
  MotionButton,
  MotionModal,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface AccountingViewProps {
  org: Organization;
  uid: string;
  actorName?: string;
  lang: AppLang;
  sales: Sale[];
  returns: ReturnRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  accounts: FinancialAccount[];
  currencies: CurrencyConfig[];
  canManageAccounting: boolean;
  canManageCurrencies: boolean;
  onReload: () => Promise<void>;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  org,
  uid,
  actorName = 'المدير',
  lang,
  sales,
  returns,
  payments,
  expenses,
  purchases,
  customers,
  suppliers,
  accounts,
  currencies,
  canManageAccounting,
  canManageCurrencies,
  onReload,
}) => {
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'cash' | 'bank'>('cash');
  const [accInitialBalance, setAccInitialBalance] = useState(0);
  const [currCode, setCurrCode] = useState('EUR');
  const [currRate, setCurrRate] = useState(4.0);
  const [reconcileTarget, setReconcileTarget] = useState<FinancialAccount | null>(null);
  const [reconcileVal, setReconcileVal] = useState(0);
  const [transferFilter, setTransferFilter] = useState<'all' | 'pending_verification' | 'confirmed' | 'rejected'>('all');
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const transferPayments = useMemo(() => {
    return [...payments]
      .filter(
        (p) =>
          p.methodType !== 'cash' ||
          Boolean(p.receiptUrl) ||
          Boolean(p.transferReference) ||
          Boolean(p.transferStatus),
      )
      .filter((p) => {
        if (transferFilter === 'all') return true;
        const effectiveStatus = p.transferStatus ?? 'confirmed';
        return effectiveStatus === transferFilter;
      })
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  }, [payments, transferFilter]);

  const handleVerifyTransfer = async (
    payment: PaymentRecord,
    decision: 'confirmed' | 'rejected',
  ) => {
    if (!canManageAccounting) return;
    setVerifyingPaymentId(payment.id);
    try {
      const acc = accounts.find((a) => a.id === payment.accountId);
      const res = verifyTransferPaymentRecord({
        payment,
        decision,
        account: acc,
        actorName,
      });
      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        {
          subcollection: 'payments',
          id: res.updatedPayment.id,
          data: res.updatedPayment as unknown as Record<string, unknown>,
          isNew: false,
        },
      ];
      if (res.updatedAccount && acc && res.updatedAccount.balance !== acc.balance) {
        ops.push({
          subcollection: 'accounts',
          id: res.updatedAccount.id,
          data: res.updatedAccount as unknown as Record<string, unknown>,
          isNew: false,
        });
      }
      await commitAtomicBatchWrites(org.id, ops);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: decision === 'confirmed' ? 'تأكيد حوالة مالية' : 'رفض حوالة مالية',
        entityType: 'payment',
        entityId: payment.id,
        details: `${payment.partyName} - ${formatMoney(payment.amountBase, org.baseCurrency, lang)} (${payment.providerName || payment.methodName})`,
      });
      setStatusMsg(
        decision === 'confirmed'
          ? `تم تأكيد استلام الحوالة (${payment.partyName}) وتحديث الرصيد المالي بنجاح.`
          : `تم رفض الحوالة (${payment.partyName}) وتعديل القيود المالية تلقائياً.`,
      );
      await onReload();
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        sales,
        returns,
        payments,
        expenses,
        purchases,
        customers,
        suppliers,
      }),
    [sales, returns, payments, expenses, purchases, customers, suppliers],
  );

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const acc: FinancialAccount = {
      id: makeId('acc'),
      orgId: org.id,
      createdBy: uid,
      name: accName.trim(),
      type: accType,
      currency: org.baseCurrency,
      balance: accInitialBalance,
    };
    await saveOrgDoc(org.id, 'accounts', acc, true);
    setAccName('');
    setAccInitialBalance(0);
    setStatusMsg(`تم إنشاء الحساب المالي (${acc.name}).`);
    await onReload();
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTarget) return;
    await saveOrgDoc(
      org.id,
      'accounts',
      {
        ...reconcileTarget,
        reconciledBalance: reconcileVal,
        balance: reconcileVal,
        lastReconciledAt: new Date().toISOString(),
      },
      false,
    );
    setStatusMsg(`تمت مطابقة رصيد (${reconcileTarget.name}) بنجاح.`);
    setReconcileTarget(null);
    await onReload();
  };

  const handleSaveCurrencyRate = async (c: CurrencyConfig, nextRate: number) => {
    if (nextRate <= 0) return;
    await saveOrgDoc(
      org.id,
      'currencies',
      {
        ...c,
        rateToBase: nextRate,
        updatedAtIso: new Date().toISOString(),
      },
      false,
    );
    setStatusMsg(`تم تحديث سعر صرف ${c.code} دون تغيير المعاملات التاريخية السابقة.`);
    await onReload();
  };

  const handleAddCurrency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currRate <= 0) return;
    const cat = CURRENCY_CATALOG.find((x) => x.code === currCode) || { code: currCode, nameAr: currCode, symbol: currCode };
    const cfg: CurrencyConfig = {
      id: `cur_${cat.code}`,
      orgId: org.id,
      createdBy: uid,
      code: cat.code,
      nameAr: cat.nameAr,
      symbol: cat.symbol,
      rateToBase: currRate,
      isBase: cat.code === org.baseCurrency,
      updatedAtIso: new Date().toISOString(),
    };
    await saveOrgDoc(org.id, 'currencies', cfg, true);
    setStatusMsg(`تمت إضافة / تفعيل عملة ${cat.code}.`);
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.accounting.glassTint} ${SECTION_ICON_COLORS.accounting.iconText} flex items-center justify-center shrink-0`}>
          <Wallet className="w-5 h-5 relative z-10" />
        </span>
        <div>
          <h1 className="text-2xl font-bold">
            {lang === 'ar' ? 'المحاسبة والمركز المالي والعملات' : 'Accounting & Financial Center'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
            الأرباح والخسائر، تكلفة البضاعة المباعة COGS، الحسابات النقدية والبنكية، المطابقة، وأسعار الصرف
          </p>
        </div>
      </div>

      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      {/* Real P&L Summary */}
      <MotionStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">صافي المبيعات (بعد المرتجعات)</p>
          <p className="text-lg font-bold tabular-nums">
            <AnimatedNumber value={summary.netSales} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">تكلفة البضاعة المباعة (COGS)</p>
          <p className="text-lg font-bold tabular-nums">
            <AnimatedNumber value={summary.costOfGoodsSold} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">مجمل الربح</p>
          <p className="text-lg font-bold tabular-nums text-emerald-500">
            <AnimatedNumber value={summary.grossProfit} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">صافي الربح (بعد المصروفات)</p>
          <p className={`text-lg font-bold tabular-nums ${summary.netProfit >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
            <AnimatedNumber value={summary.netProfit} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">النقد المحصل الفعلي</p>
          <p className="text-lg font-bold tabular-nums">
            <AnimatedNumber value={summary.cashReceived} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">ذمم العملاء (أصول لك)</p>
          <p className="text-lg font-bold tabular-nums text-[#0F6B5B] dark:text-[#7FE0C7]">
            <AnimatedNumber value={summary.outstandingReceivables} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">مستحقات الموردين (التزامات)</p>
          <p className="text-lg font-bold tabular-nums text-amber-500">
            <AnimatedNumber value={summary.supplierPayables} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
        <MotionStaggerItem hoverLift className="glass-panel rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-500">إجمالي الخصومات والمرتجعات</p>
          <p className="text-lg font-bold tabular-nums">
            <AnimatedNumber value={summary.discountsTotal + summary.returnsTotal} formatter={(v) => formatMoney(v, org.baseCurrency, lang)} />
          </p>
        </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* Cash & Bank Accounts + Reconciliation */}
      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionStaggerItem className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Banknote className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
            الحسابات النقدية والبنكية والمطابقة
          </h2>
          <div className="space-y-2.5">
            {accounts.map((acc) => (
              <div key={acc.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
                <div>
                  <p className="font-semibold text-sm">{acc.name}</p>
                  <p className="text-xs text-slate-500">
                    {acc.type === 'cash' ? 'صندوق نقدي' : 'حساب بنكي'}
                    {acc.lastReconciledAt ? ` · آخر مطابقة ${acc.lastReconciledAt.slice(0, 10)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-base font-bold tabular-nums">{formatMoney(acc.balance, acc.currency, lang)}</span>
                  {canManageAccounting && (
                    <button
                      type="button"
                      onClick={() => {
                        setReconcileTarget(acc);
                        setReconcileVal(acc.balance);
                      }}
                      className="px-3 py-1 rounded-lg border border-slate-300 dark:border-white/15 text-xs flex items-center gap-1"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      مطابقة
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {canManageAccounting && (
            <form onSubmit={handleAddAccount} className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <input type="text" value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="اسم صندوق / حساب بنكي جديد" className="flex-1 min-w-[160px] rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs" />
              <select value={accType} onChange={(e) => setAccType(e.target.value as 'cash' | 'bank')} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-xs">
                <option value="cash">نقدي</option>
                <option value="bank">بنكي</option>
              </select>
              <input type="number" step="0.01" value={accInitialBalance} onChange={(e) => setAccInitialBalance(Number(e.target.value))} placeholder="رصيد افتتاحي" className="w-28 rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-2 text-xs tabular-nums" />
              <MotionButton type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold">إضافة حساب</MotionButton>
            </form>
          )}
        </MotionStaggerItem>

        {/* Multi-currency management */}
        <MotionStaggerItem className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
            إدارة العملات وأسعار الصرف ({org.baseCurrency} عملة الأساس)
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
            تحديث سعر الصرف يطبق على المعاملات الجديدة فقط ويحفظ السجلات التاريخية بقيمتها وقت حدوثها.
          </p>
          <div className="space-y-2">
            {currencies.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs">
                <div>
                  <span className="font-bold">{c.code} ({c.symbol})</span>
                  <span className="text-slate-500 mr-1.5">{c.nameAr}</span>
                </div>
                {c.isBase ? (
                  <span className="font-semibold text-emerald-500 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    عملة الأساس (1.00)
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      defaultValue={c.rateToBase}
                      disabled={!canManageCurrencies}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v > 0 && v !== c.rateToBase) void handleSaveCurrencyRate(c, v);
                      }}
                      className="w-20 rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1 tabular-nums text-left"
                    />
                    <span>{org.baseCurrency}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
          {canManageCurrencies && (
            <form onSubmit={handleAddCurrency} className="flex gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <select value={currCode} onChange={(e) => setCurrCode(e.target.value)} className="rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-xs">
                {CURRENCY_CATALOG.map((c) => <option key={c.code} value={c.code}>{c.code} - {c.nameAr}</option>)}
              </select>
              <input type="number" step="0.01" value={currRate} onChange={(e) => setCurrRate(Number(e.target.value))} className="w-24 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2.5 py-2 text-xs tabular-nums" />
              <MotionButton type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity">تفعيل</MotionButton>
            </form>
          )}
        </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* Bank & E-Wallet Transfer Receipt Tracking & Confirmation */}
      <MotionStaggerGrid>
        <MotionStaggerItem className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
                متابعة الحوالات والوصولات (المحافظ والبنوك)
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
                مراجعة روابط وصولات التحويل الإلكتروني والبنكي وتأكيد استلامها أو رفضها مع الترحيل الآلي لأرصدة الحسابات
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'pending_verification', label: 'بانتظار التأكيد' },
                  { id: 'confirmed', label: 'مؤكدة' },
                  { id: 'rejected', label: 'مرفوضة' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTransferFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl font-medium transition ${
                    transferFilter === f.id
                      ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white shadow-sm'
                      : 'border border-slate-300 dark:border-white/15 text-slate-700 dark:text-[#B8D6CD]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {transferPayments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              لا توجد حوالات بنكية أو إلكترونية مطابقة للتصفية الحالية.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                    <th className="py-2 text-right">التاريخ</th>
                    <th className="py-2 text-right">الجهة / الطرف</th>
                    <th className="py-2 text-right">المحفظة / البنك</th>
                    <th className="py-2 text-right">المرجع والوصل</th>
                    <th className="py-2 text-right">المبلغ</th>
                    <th className="py-2 text-right">الحالة</th>
                    <th className="py-2 text-left">التحقق والربط</th>
                  </tr>
                </thead>
                <tbody>
                  {transferPayments.map((p) => {
                    const st = p.transferStatus ?? 'confirmed';
                    const safeUrl = sanitizeExternalReceiptUrl(p.receiptUrl);
                    const acc = accounts.find((a) => a.id === p.accountId);
                    return (
                      <tr key={p.id} className="border-b border-slate-100 dark:border-white/5">
                        <td className="py-2.5 font-mono-tabular">
                          {p.paidAt.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 font-semibold">
                          <div>{p.partyName}</div>
                          <div className="text-[10px] text-slate-500">
                            {p.direction === 'supplier_payment' ? 'دفعة مورد' : 'قبض / مبيعات'}
                          </div>
                        </td>
                        <td className="py-2.5">
                          <div className="font-medium">{p.providerName || p.methodName}</div>
                          {acc && <div className="text-[10px] text-slate-500">{acc.name}</div>}
                        </td>
                        <td className="py-2.5 space-y-1">
                          {p.transferReference && (
                            <div className="font-mono-tabular text-[11px]">مرجع: {p.transferReference}</div>
                          )}
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1CA88A]/15 text-[#0F6B5B] dark:text-[#7FE0C7] font-semibold hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              عرض الوصل
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-400">بدون رابط وصل</span>
                          )}
                        </td>
                        <td className="py-2.5 font-bold tabular-nums">
                          {formatMoney(p.amountBase, org.baseCurrency, lang)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold ${
                              st === 'confirmed'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : st === 'pending_verification'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-red-500/15 text-red-600 dark:text-red-400'
                            }`}
                          >
                            {st === 'confirmed'
                              ? 'مؤكدة'
                              : st === 'pending_verification'
                                ? 'بانتظار التأكيد'
                                : 'مرفوضة'}
                          </span>
                        </td>
                        <td className="py-2.5 text-left">
                          {canManageAccounting && (
                            <div className="flex items-center justify-end gap-1.5">
                              {st !== 'confirmed' && (
                                <button
                                  type="button"
                                  disabled={verifyingPaymentId === p.id}
                                  onClick={() => void handleVerifyTransfer(p, 'confirmed')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 hover:bg-emerald-500 disabled:opacity-50"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  تأكيد
                                </button>
                              )}
                              {st !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={verifyingPaymentId === p.id}
                                  onClick={() => void handleVerifyTransfer(p, 'rejected')}
                                  className="px-2.5 py-1 rounded-lg border border-red-500/40 text-red-500 font-semibold inline-flex items-center gap-1 hover:bg-red-500/10 disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  رفض
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </MotionStaggerItem>
      </MotionStaggerGrid>

      <MotionModal
        isOpen={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        ariaLabel="مطابقة رصيد الحساب"
      >
        {reconcileTarget && (
          <form onSubmit={handleReconcile} className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-bold">مطابقة رصيد: {reconcileTarget.name}</h3>
            <p className="text-xs text-slate-500 dark:text-[#B8D6CD]">الرصيد الدفتري الحالي: {formatMoney(reconcileTarget.balance, reconcileTarget.currency, lang)}</p>
            <input type="number" step="0.01" value={reconcileVal} onChange={(e) => setReconcileVal(Number(e.target.value))} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReconcileTarget(null)} className="px-3 py-2 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 text-xs">إلغاء</button>
              <MotionButton type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity">حفظ المطابقة</MotionButton>
            </div>
          </form>
        )}
      </MotionModal>
    </div>
  );
};
