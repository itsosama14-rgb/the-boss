import React, { useMemo, useState } from 'react';
import { CreditCard, Search } from 'lucide-react';
import { commitAtomicBatchWrites, logAuditEvent, makeId } from '../services/firestoreService';
import type {
  AppLang,
  Branch,
  CashSession,
  CurrencyConfig,
  ExpenseCategoryKey,
  ExpenseRecord,
  FinancialAccount,
  Organization,
  Store,
} from '../types/manager';
import { applyAccountExpense, convertCurrencyPreservingHistory } from '../utils/accountingLogic';
import { arabicMatch, EXPENSE_CATEGORIES, formatMoney } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface ExpensesViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  stores: Store[];
  branches: Branch[];
  expenses: ExpenseRecord[];
  accounts: FinancialAccount[];
  currencies: CurrencyConfig[];
  cashSessions: CashSession[];
  selectedStoreId: string;
  selectedBranchId: string;
  canManage: boolean;
  onReload: () => Promise<void>;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  org,
  uid,
  actorName,
  lang,
  stores,
  branches,
  expenses,
  accounts,
  currencies,
  cashSessions,
  selectedStoreId,
  selectedBranchId,
  canManage,
  onReload,
}) => {
  const [category, setCategory] = useState<ExpenseCategoryKey>('rent');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [currency, setCurrency] = useState(org.baseCurrency);
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [receiptNote, setReceiptNote] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const filtered = useMemo(() => {
    return [...expenses]
      .filter((e) => {
        if (selectedStoreId && e.storeId !== selectedStoreId) return false;
        if (selectedBranchId && e.branchId !== selectedBranchId) return false;
        if (catFilter && e.category !== catFilter) return false;
        if (search.trim()) {
          return arabicMatch(e.title, search) || arabicMatch(e.receiptNote || '', search);
        }
        return true;
      })
      .sort((a, b) => b.spentAt.localeCompare(a.spentAt));
  }, [expenses, selectedStoreId, selectedBranchId, catFilter, search]);

  const totalBase = filtered.reduce((s, e) => s + e.amountBase, 0);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!title.trim() || amount <= 0) {
      setErrorMsg('يرجى إدخال بيان المصروف ومبلغ صحيح أكبر من صفر.');
      return;
    }
    const acc = accounts.find((a) => a.id === (accountId || accounts[0]?.id));
    if (!acc) {
      setErrorMsg('لا يوجد حساب مالي محدد.');
      return;
    }
    const rate = currencies.find((c) => c.code === currency)?.rateToBase ?? 1;
    const amountBase = convertCurrencyPreservingHistory(amount, rate);
    const activeSession = cashSessions.find((cs) => cs.status === 'open');

    setSaving(true);
    try {
      const exp: ExpenseRecord = {
        id: makeId('exp'),
        orgId: org.id,
        createdBy: uid,
        category,
        title: title.trim(),
        storeId: selectedStoreId || stores[0]?.id || '',
        branchId: selectedBranchId || branches[0]?.id || '',
        accountId: acc.id,
        currency,
        exchangeRate: rate,
        baseCurrency: org.baseCurrency,
        amount,
        amountBase,
        receiptNote: receiptNote.trim(),
        employeeId: uid,
        employeeName: actorName,
        spentAt: new Date().toISOString(),
      };

      const { updatedAccount, updatedSession } = applyAccountExpense({
        account: acc,
        amountBase,
        cashSession: activeSession,
      });

      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'expenses', id: exp.id, data: exp as unknown as Record<string, unknown>, isNew: true },
        { subcollection: 'accounts', id: updatedAccount.id, data: updatedAccount as unknown as Record<string, unknown>, isNew: false },
      ];
      if (updatedSession) {
        ops.push({ subcollection: 'cash_sessions', id: updatedSession.id, data: updatedSession as unknown as Record<string, unknown>, isNew: false });
      }
      await commitAtomicBatchWrites(org.id, ops);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: 'تسجيل مصروف تشغيلي',
        entityType: 'expense',
        entityId: exp.id,
        details: `${exp.title} بقيمة ${amountBase} ${org.baseCurrency}`,
      });
      setTitle('');
      setAmount(0);
      setReceiptNote('');
      setStatusMsg(`تم تسجيل المصروف (${exp.title}) وخصمه من ${acc.name}.`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.expenses.glassTint} ${SECTION_ICON_COLORS.expenses.iconText} flex items-center justify-center shrink-0`}>
            <CreditCard className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">إدارة المصروفات التشغيلية</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              تصنيف المصروفات وخصمها مباشرة من الصندوق النقدي أو الحساب البنكي لتحديث صافي الربح بدقة
            </p>
          </div>
        </div>
        <div className="glass-panel rounded-xl px-4 py-2 text-xs">
          إجمالي المصروفات الظاهرة: <strong className="tabular-nums text-red-500">{formatMoney(totalBase, org.baseCurrency, lang)}</strong>
        </div>
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canManage && (
          <MotionStaggerItem className="lg:col-span-4 h-fit">
            <form onSubmit={handleSaveExpense} className="glass-panel rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold">تسجيل مصروف جديد</h2>
              <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategoryKey)} className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
                {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.ar}</option>)}
              </select>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="وصف / بيان المصروف *" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" step="0.01" value={amount || ''} onChange={(e) => setAmount(Number(e.target.value))} placeholder="المبلغ" className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums" />
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-sm">
                  {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
              </div>
              <select value={accountId || accounts[0]?.id || ''} onChange={(e) => setAccountId(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, a.currency, lang)})</option>)}
              </select>
              <input type="text" value={receiptNote} onChange={(e) => setReceiptNote(e.target.value)} placeholder="رقم الإيصال / ملاحظة مرفق" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
              <MotionButton type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity">
                تسجيل المصروف
              </MotionButton>
            </form>
          </MotionStaggerItem>
        )}

        <MotionStaggerItem className={`${canManage ? 'lg:col-span-8' : 'lg:col-span-12'} glass-panel rounded-2xl p-5 space-y-4 overflow-x-auto`}>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute top-2.5 right-3 text-slate-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث في المصروفات..." className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-xs" />
            </div>
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs">
              <option value="">كل التصنيفات</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.ar}</option>)}
            </select>
          </div>

          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا توجد مصروفات مسجلة بعد.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  <th className="py-2 text-right">التاريخ</th>
                  <th className="py-2 text-right">التصنيف</th>
                  <th className="py-2 text-right">البيان</th>
                  <th className="py-2 text-right">الحساب</th>
                  <th className="py-2 text-left">المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ex) => (
                  <tr key={ex.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 text-xs font-mono-tabular">{ex.spentAt.slice(0, 10)}</td>
                    <td className="py-3 text-xs">{EXPENSE_CATEGORIES.find((c) => c.key === ex.category)?.ar || ex.category}</td>
                    <td className="py-3 font-medium">{ex.title}</td>
                    <td className="py-3 text-xs">{accounts.find((a) => a.id === ex.accountId)?.name || '-'}</td>
                    <td className="py-3 text-left tabular-nums font-bold text-red-500">
                      {formatMoney(ex.amount, ex.currency, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </MotionStaggerItem>
      </MotionStaggerGrid>
    </div>
  );
};
