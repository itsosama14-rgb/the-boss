import React, { useMemo, useState } from 'react';
import { FileText, Search, Users, Wallet } from 'lucide-react';
import { commitAtomicBatchWrites, makeId, saveOrgDoc } from '../services/firestoreService';
import type {
  AppLang,
  Branch,
  Customer,
  FinancialAccount,
  Organization,
  PaymentRecord,
  Sale,
  Store,
} from '../types/manager';
import { arabicMatch, formatMoney } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { AnimatedAlertBanner, MotionButton, MotionModal } from './MotionPrimitives';

interface CustomersViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  stores: Store[];
  branches: Branch[];
  customers: Customer[];
  sales: Sale[];
  payments: PaymentRecord[];
  accounts: FinancialAccount[];
  selectedStoreId: string;
  selectedBranchId: string;
  canManage: boolean;
  onReload: () => Promise<void>;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  org,
  uid,
  actorName,
  lang,
  stores,
  branches,
  customers,
  sales,
  payments,
  accounts,
  selectedStoreId,
  selectedBranchId,
  canManage,
  onReload,
}) => {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState(1000);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Collect payment modal
  const [collectTarget, setCollectTarget] = useState<Customer | null>(null);
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectAccountId, setCollectAccountId] = useState(accounts[0]?.id || '');

  // Statement modal
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);

  const filtered = useMemo(
    () =>
      customers.filter(
        (c) => arabicMatch(c.name, search) || arabicMatch(c.phone, search) || arabicMatch(c.address, search),
      ),
    [customers, search],
  );

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim()) {
      setErrorMsg('يرجى إدخال اسم العميل.');
      return;
    }
    setSaving(true);
    try {
      const cust: Customer = {
        id: makeId('cust'),
        orgId: org.id,
        createdBy: uid,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
        debtBalance: 0,
        creditLimit: Math.max(0, Number(creditLimit) || 0),
        loyaltyPoints: 0,
        totalPurchases: 0,
      };
      await saveOrgDoc(org.id, 'customers', cust, true);
      setName('');
      setPhone('');
      setAddress('');
      setNotes('');
      setStatusMsg(`تمت إضافة العميل (${cust.name}).`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleCollectDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget || collectAmount <= 0) return;
    setSaving(true);
    try {
      const acc = accounts.find((a) => a.id === (collectAccountId || accounts[0]?.id));
      const rec: PaymentRecord = {
        id: makeId('rec'),
        orgId: org.id,
        createdBy: uid,
        direction: 'customer_receipt',
        partyId: collectTarget.id,
        partyName: collectTarget.name,
        storeId: selectedStoreId || stores[0]?.id || '',
        branchId: selectedBranchId || branches[0]?.id || '',
        accountId: acc?.id || 'acc_cash_main',
        methodType: acc?.type === 'bank' ? 'bank_transfer' : 'cash',
        methodName: acc?.name || 'نقداً',
        currency: org.baseCurrency,
        exchangeRate: 1,
        baseCurrency: org.baseCurrency,
        amount: collectAmount,
        amountBase: collectAmount,
        employeeId: uid,
        employeeName: actorName,
        notes: `سند قبض من العميل: ${collectTarget.name}`,
        paidAt: new Date().toISOString(),
      };
      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'payments', id: rec.id, data: rec as unknown as Record<string, unknown>, isNew: true },
        {
          subcollection: 'customers',
          id: collectTarget.id,
          data: {
            ...collectTarget,
            debtBalance: Math.max(0, Math.round((collectTarget.debtBalance - collectAmount) * 100) / 100),
          } as unknown as Record<string, unknown>,
          isNew: false,
        },
      ];
      if (acc) {
        ops.push({
          subcollection: 'accounts',
          id: acc.id,
          data: { ...acc, balance: Math.round((acc.balance + collectAmount) * 100) / 100 } as unknown as Record<string, unknown>,
          isNew: false,
        });
      }
      await commitAtomicBatchWrites(org.id, ops);
      setCollectTarget(null);
      setStatusMsg(`تم تحصيل مبلغ ${formatMoney(collectAmount, org.baseCurrency, lang)} من العميل (${collectTarget.name}).`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.customers.glassTint} ${SECTION_ICON_COLORS.customers.iconText} flex items-center justify-center shrink-0`}>
            <Users className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">إدارة العملاء والذمم المدينة</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              الديون، الحدود الائتمانية، نقاط الولاء، سندات القبض، وكشوف الحساب
            </p>
          </div>
        </div>
        <div className="relative w-64">
          <Search className="w-4 h-4 absolute top-2.5 right-3 text-slate-400" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالاسم أو الهاتف..." className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-sm" />
        </div>
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canManage && (
          <form onSubmit={handleAddCustomer} className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-bold">إضافة عميل جديد</h2>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم العميل *" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الهاتف" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="العنوان" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">الحد الائتماني الأقصى ({org.baseCurrency})</label>
              <input type="number" min={0} value={creditLimit} onChange={(e) => setCreditLimit(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums" />
            </div>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            <MotionButton type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition">
              حفظ العميل
            </MotionButton>
          </form>
        )}

        <div className={`${canManage ? 'lg:col-span-8' : 'lg:col-span-12'} glass-panel rounded-2xl p-5 overflow-x-auto`}>
          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا يوجد عملاء مسجلون بعد.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  <th className="py-2 text-right">العميل</th>
                  <th className="py-2 text-right">الهاتف</th>
                  <th className="py-2 text-right">المشتريات</th>
                  <th className="py-2 text-right">الدين الحالي</th>
                  <th className="py-2 text-right">الولاء</th>
                  <th className="py-2 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-semibold">{c.name}</td>
                    <td className="py-3 text-xs">{c.phone || '-'}</td>
                    <td className="py-3 text-xs tabular-nums">{formatMoney(c.totalPurchases, org.baseCurrency, lang)}</td>
                    <td className={`py-3 text-xs tabular-nums font-bold ${c.debtBalance > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                      {formatMoney(c.debtBalance, org.baseCurrency, lang)}
                    </td>
                    <td className="py-3 text-xs tabular-nums">{c.loyaltyPoints} نقطة</td>
                    <td className="py-3 text-left">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => setStatementCustomer(c)} className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 text-xs inline-flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" />
                          كشف حساب
                        </button>
                        {canManage && c.debtBalance > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCollectTarget(c);
                              setCollectAmount(c.debtBalance);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#1CA88A]/15 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#1CA88A]/25 transition"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            تحصيل
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <MotionModal
        isOpen={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        ariaLabel="تحصيل دفعة من العميل"
      >
        {collectTarget && (
          <form onSubmit={handleCollectDebt} className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-bold">تحصيل دفعة من العميل: {collectTarget.name}</h3>
            <input type="number" step="0.01" max={collectTarget.debtBalance} value={collectAmount} onChange={(e) => setCollectAmount(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm tabular-nums" />
            <select value={collectAccountId || accounts[0]?.id || ''} onChange={(e) => setCollectAccountId(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCollectTarget(null)} className="px-3 py-2 rounded-xl border text-xs">إلغاء</button>
              <MotionButton type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold">تأكيد القبض</MotionButton>
            </div>
          </form>
        )}
      </MotionModal>

      <MotionModal
        isOpen={Boolean(statementCustomer)}
        onClose={() => setStatementCustomer(null)}
        ariaLabel="كشف حساب العميل"
      >
        {statementCustomer && (
          <div className="glass-panel rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">كشف حساب العميل: {statementCustomer.name}</h3>
              <div className="flex gap-2">
                <MotionButton type="button" onClick={() => window.print()} className="px-3 py-1 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs">طباعة</MotionButton>
                <button type="button" onClick={() => setStatementCustomer(null)} className="px-3 py-1 rounded-lg border text-xs">إغلاق</button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10">
                <span className="text-slate-500">إجمالي المشتريات:</span>
                <p className="font-bold tabular-nums mt-0.5">{formatMoney(statementCustomer.totalPurchases, org.baseCurrency, lang)}</p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10">
                <span className="text-slate-500">الرصيد المتبقي:</span>
                <p className="font-bold tabular-nums mt-0.5 text-amber-500">{formatMoney(statementCustomer.debtBalance, org.baseCurrency, lang)}</p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10">
                <span className="text-slate-500">الحد الائتماني:</span>
                <p className="font-bold tabular-nums mt-0.5">{formatMoney(statementCustomer.creditLimit, org.baseCurrency, lang)}</p>
              </div>
            </div>
            <div className="space-y-2 text-xs">
              <p className="font-bold">الفواتير وسندات القبض:</p>
              {sales.filter((s) => s.customerId === statementCustomer.id).map((s) => (
                <div key={s.id} className="flex justify-between p-2 rounded-lg border border-slate-200 dark:border-white/10">
                  <span>فاتورة {s.invoiceNumber} ({s.soldAt.slice(0, 10)})</span>
                  <span className="tabular-nums font-semibold">إجمالي: {formatMoney(s.totalAmount, s.currency, lang)} · ذمة: {formatMoney(s.debtAmount, s.currency, lang)}</span>
                </div>
              ))}
              {payments.filter((p) => p.partyId === statementCustomer.id && p.direction === 'customer_receipt').map((p) => (
                <div key={p.id} className="flex justify-between p-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                  <span>سند قبض ({p.paidAt.slice(0, 10)}) - {p.methodName}</span>
                  <span className="tabular-nums font-bold text-emerald-500">-{formatMoney(p.amountBase, org.baseCurrency, lang)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </MotionModal>
    </div>
  );
};
