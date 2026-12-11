import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Coins, Scale, Wallet } from 'lucide-react';
import { makeId, saveOrgDoc } from '../services/firestoreService';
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
import { computeFinancialSummary } from '../utils/accountingLogic';
import { CURRENCY_CATALOG, formatMoney } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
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
  const [statusMsg, setStatusMsg] = useState('');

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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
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
        </div>

        {/* Multi-currency management */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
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
              <MotionButton type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition">تفعيل</MotionButton>
            </form>
          )}
        </div>
      </div>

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
              <MotionButton type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition">حفظ المطابقة</MotionButton>
            </div>
          </form>
        )}
      </MotionModal>
    </div>
  );
};
