import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link2, PackageCheck, Plus, RotateCcw, ShoppingBag, Truck, Wallet } from 'lucide-react';
import { commitAtomicBatchWrites, logAuditEvent, makeId, saveOrgDoc } from '../services/firestoreService';
import type {
  AppLang,
  Branch,
  CurrencyConfig,
  FinancialAccount,
  Organization,
  PaymentRecord,
  Product,
  Purchase,
  PurchaseItem,
  ReturnRecord,
  StockLevel,
  Store,
  Supplier,
  Warehouse,
} from '../types/manager';
import { convertCurrencyPreservingHistory, receivePurchaseGoods } from '../utils/accountingLogic';
import { arabicMatch, formatMoney } from '../utils/i18n';
import { applyStockMovement, buildStockLevelId } from '../utils/inventoryLogic';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE } from '../utils/motionPresets';
import { sanitizeExternalReceiptUrl } from '../utils/urlValidation';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionModal,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface SuppliersPurchasesViewProps {
  mode: 'suppliers' | 'purchases';
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  stores: Store[];
  branches: Branch[];
  warehouses: Warehouse[];
  suppliers: Supplier[];
  purchases: Purchase[];
  products: Product[];
  stockLevels: StockLevel[];
  accounts: FinancialAccount[];
  currencies: CurrencyConfig[];
  selectedStoreId: string;
  selectedBranchId: string;
  canManageSuppliers: boolean;
  canManagePurchases: boolean;
  onReload: () => Promise<void>;
}

export const SuppliersPurchasesView: React.FC<SuppliersPurchasesViewProps> = ({
  mode,
  org,
  uid,
  actorName,
  lang,
  stores,
  branches,
  warehouses,
  suppliers,
  purchases,
  products,
  stockLevels,
  accounts,
  currencies,
  selectedStoreId,
  selectedBranchId,
  canManageSuppliers,
  canManagePurchases,
  onReload,
}) => {
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Supplier Form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');

  // Supplier Payment Modal
  const [paySupplier, setPaySupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payAccountId, setPayAccountId] = useState(accounts[0]?.id || '');
  const [payProviderName, setPayProviderName] = useState('');
  const [payTransferRef, setPayTransferRef] = useState('');
  const [payReceiptUrl, setPayReceiptUrl] = useState('');

  // Purchase Order Form
  const [purSupplierId, setPurSupplierId] = useState(suppliers[0]?.id || '');
  const [purWarehouseId, setPurWarehouseId] = useState(warehouses[0]?.id || '');
  const [purCurrency, setPurCurrency] = useState(org.baseCurrency);
  const [purPaid, setPurPaid] = useState(0);
  const [purAccountId, setPurAccountId] = useState(accounts[0]?.id || '');
  const [purTransferRef, setPurTransferRef] = useState('');
  const [purReceiptUrl, setPurReceiptUrl] = useState('');
  const [purItems, setPurItems] = useState<PurchaseItem[]>([]);
  const [lineProdId, setLineProdId] = useState(products[0]?.id || '');
  const [lineQty, setLineQty] = useState(10);
  const [lineCost, setLineCost] = useState(0);

  // Receiving Modal
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, number>>({});

  const levelsMap = useMemo(() => {
    const m = new Map<string, StockLevel>();
    for (const l of stockLevels) m.set(l.id, l);
    return m;
  }, [stockLevels]);

  const filteredSuppliers = useMemo(
    () =>
      suppliers.filter(
        (s) => arabicMatch(s.name, search) || arabicMatch(s.phone, search) || arabicMatch(s.contactName, search),
      ),
    [suppliers, search],
  );

  const filteredPurchases = useMemo(
    () =>
      [...purchases]
        .filter((p) => {
          if (selectedStoreId && p.storeId !== selectedStoreId) return false;
          if (selectedBranchId && p.branchId !== selectedBranchId) return false;
          if (search.trim()) {
            return arabicMatch(p.invoiceNumber, search) || arabicMatch(p.supplierName, search);
          }
          return true;
        })
        .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)),
    [purchases, selectedStoreId, selectedBranchId, search],
  );

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!supName.trim()) {
      setErrorMsg('يرجى إدخال اسم المورد.');
      return;
    }
    setSaving(true);
    try {
      const sup: Supplier = {
        id: makeId('sup'),
        orgId: org.id,
        createdBy: uid,
        name: supName.trim(),
        contactName: supContact.trim(),
        phone: supPhone.trim(),
        address: supAddress.trim(),
        notes: supNotes.trim(),
        balance: 0,
      };
      await saveOrgDoc(org.id, 'suppliers', sup, true);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupAddress('');
      setSupNotes('');
      setStatusMsg(`تمت إضافة المورد (${sup.name}) بنجاح.`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier || payAmount <= 0) return;
    setErrorMsg('');
    const acc = accounts.find((a) => a.id === (payAccountId || accounts[0]?.id));
    const isBankTransfer = acc?.type === 'bank';
    let safeReceiptUrl: string | undefined;
    if (payReceiptUrl.trim()) {
      const validated = sanitizeExternalReceiptUrl(payReceiptUrl);
      if (!validated) {
        setErrorMsg('رابط الوصل غير صالح. يجب أن يبدأ بـ https:// أو http://.');
        return;
      }
      safeReceiptUrl = validated;
    }

    setSaving(true);
    try {
      const payId = makeId('pay');
      const paymentRec: PaymentRecord = {
        id: payId,
        orgId: org.id,
        createdBy: uid,
        direction: 'supplier_payment',
        partyId: paySupplier.id,
        partyName: paySupplier.name,
        storeId: selectedStoreId || stores[0]?.id || '',
        branchId: selectedBranchId || branches[0]?.id || '',
        accountId: acc?.id || 'acc_cash_main',
        methodType: isBankTransfer ? 'bank_transfer' : 'cash',
        methodName: acc?.name || 'نقداً',
        currency: org.baseCurrency,
        exchangeRate: 1,
        baseCurrency: org.baseCurrency,
        amount: payAmount,
        amountBase: payAmount,
        employeeId: uid,
        employeeName: actorName,
        notes: `سداد مستحقات مورد: ${paySupplier.name}`,
        paidAt: new Date().toISOString(),
        ...(safeReceiptUrl ? { receiptUrl: safeReceiptUrl } : {}),
        ...(payTransferRef.trim() ? { transferReference: payTransferRef.trim() } : {}),
        ...(payProviderName.trim() ? { providerName: payProviderName.trim() } : {}),
        ...(isBankTransfer || safeReceiptUrl ? { transferStatus: 'confirmed', accountCredited: true } : {}),
      };
      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'payments', id: paymentRec.id, data: paymentRec as unknown as Record<string, unknown>, isNew: true },
        {
          subcollection: 'suppliers',
          id: paySupplier.id,
          data: {
            ...paySupplier,
            balance: Math.max(0, Math.round((paySupplier.balance - payAmount) * 100) / 100),
          } as unknown as Record<string, unknown>,
          isNew: false,
        },
      ];
      if (acc) {
        ops.push({
          subcollection: 'accounts',
          id: acc.id,
          data: {
            ...acc,
            balance: Math.round((acc.balance - payAmount) * 100) / 100,
          } as unknown as Record<string, unknown>,
          isNew: false,
        });
      }
      await commitAtomicBatchWrites(org.id, ops);
      setPaySupplier(null);
      setPayAmount(0);
      setPayProviderName('');
      setPayTransferRef('');
      setPayReceiptUrl('');
      setStatusMsg(`تم تسجيل دفعة للمورد (${paySupplier.name}) بنجاح.`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleAddPurchaseLine = () => {
    const prod = products.find((p) => p.id === (lineProdId || products[0]?.id));
    if (!prod || lineQty <= 0) return;
    const cost = lineCost > 0 ? lineCost : prod.purchaseCost;
    setPurItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        productName: prod.name,
        orderedQty: lineQty,
        receivedQty: 0,
        unitCost: cost,
        lineTotal: Math.round(cost * lineQty * 100) / 100,
      },
    ]);
    setLineQty(10);
    setLineCost(0);
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const sup = suppliers.find((s) => s.id === (purSupplierId || suppliers[0]?.id));
    const wh = warehouses.find((w) => w.id === (purWarehouseId || warehouses[0]?.id));
    if (!sup || !wh || purItems.length === 0) {
      setErrorMsg('يرجى اختيار المورد والمستودع وإضافة صنف واحد على الأقل.');
      return;
    }

    const subtotal = purItems.reduce((s, i) => s + i.lineTotal, 0);
    const rate = currencies.find((c) => c.code === purCurrency)?.rateToBase ?? 1;
    const totalBase = convertCurrencyPreservingHistory(subtotal, rate);
    const paidBase = convertCurrencyPreservingHistory(Math.min(subtotal, Math.max(0, purPaid)), rate);
    const debtBase = Math.max(0, Math.round((totalBase - paidBase) * 100) / 100);
    const purId = makeId('pur');
    const invoiceNumber = `PUR-${Date.now().toString().slice(-6)}`;

    let safePurReceiptUrl: string | undefined;
    if (purReceiptUrl.trim()) {
      const validated = sanitizeExternalReceiptUrl(purReceiptUrl);
      if (!validated) {
        setErrorMsg('رابط الوصل غير صالح. يجب أن يبدأ بـ https:// أو http://.');
        return;
      }
      safePurReceiptUrl = validated;
    }

    setSaving(true);
    try {
      const purchaseDoc: Purchase = {
        id: purId,
        orgId: org.id,
        createdBy: uid,
        invoiceNumber,
        storeId: wh.storeId,
        branchId: wh.branchId,
        warehouseId: wh.id,
        supplierId: sup.id,
        supplierName: sup.name,
        status: 'ordered',
        currency: purCurrency,
        exchangeRate: rate,
        baseCurrency: org.baseCurrency,
        subtotal,
        totalBase,
        paidAmount: Math.min(subtotal, Math.max(0, purPaid)),
        remainingDebt: debtBase,
        items: purItems,
        notes: '',
        purchasedAt: new Date().toISOString(),
      };

      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'purchases', id: purchaseDoc.id, data: purchaseDoc as unknown as Record<string, unknown>, isNew: true },
        {
          subcollection: 'suppliers',
          id: sup.id,
          data: {
            ...sup,
            balance: Math.round((sup.balance + debtBase) * 100) / 100,
          } as unknown as Record<string, unknown>,
          isNew: false,
        },
      ];

      if (paidBase > 0) {
        const acc = accounts.find((a) => a.id === (purAccountId || accounts[0]?.id));
        const isBankTransfer = acc?.type === 'bank';
        const payRec: PaymentRecord = {
          id: makeId('pay'),
          orgId: org.id,
          createdBy: uid,
          direction: 'supplier_payment',
          partyId: sup.id,
          partyName: sup.name,
          referenceId: purId,
          storeId: wh.storeId,
          branchId: wh.branchId,
          accountId: acc?.id || 'acc_cash_main',
          methodType: isBankTransfer ? 'bank_transfer' : 'cash',
          methodName: acc?.name || 'نقداً',
          currency: purCurrency,
          exchangeRate: rate,
          baseCurrency: org.baseCurrency,
          amount: Math.min(subtotal, purPaid),
          amountBase: paidBase,
          employeeId: uid,
          employeeName: actorName,
          notes: `دفعة فاتورة شراء ${invoiceNumber}`,
          paidAt: new Date().toISOString(),
          ...(safePurReceiptUrl ? { receiptUrl: safePurReceiptUrl } : {}),
          ...(purTransferRef.trim() ? { transferReference: purTransferRef.trim() } : {}),
          ...(isBankTransfer || safePurReceiptUrl ? { transferStatus: 'confirmed', accountCredited: true } : {}),
        };
        ops.push({ subcollection: 'payments', id: payRec.id, data: payRec as unknown as Record<string, unknown>, isNew: true });
        if (acc) {
          ops.push({
            subcollection: 'accounts',
            id: acc.id,
            data: { ...acc, balance: Math.round((acc.balance - paidBase) * 100) / 100 } as unknown as Record<string, unknown>,
            isNew: false,
          });
        }
      }

      await commitAtomicBatchWrites(org.id, ops);
      setPurItems([]);
      setPurPaid(0);
      setPurTransferRef('');
      setPurReceiptUrl('');
      setStatusMsg(`تم إنشاء فاتورة الشراء ${invoiceNumber}. يمكنك الآن استلام البضاعة للمستودع.`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleOpenReceive = (p: Purchase) => {
    setReceiveTarget(p);
    const map: Record<string, number> = {};
    p.items.forEach((i) => {
      map[i.productId] = Math.max(0, i.orderedQty - i.receivedQty);
    });
    setReceiveQtys(map);
  };

  const handleConfirmReceive = async () => {
    if (!receiveTarget) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const deliveries = receiveTarget.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        receivedNow: receiveQtys[i.productId] ?? 0,
      }));
      const res = receivePurchaseGoods({
        purchase: receiveTarget,
        deliveries,
        employeeId: uid,
        employeeName: actorName,
        stockLevelsMap: levelsMap,
      });

      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
        { subcollection: 'purchases', id: res.updatedPurchase.id, data: res.updatedPurchase as unknown as Record<string, unknown>, isNew: false },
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
      await commitAtomicBatchWrites(org.id, ops);
      setReceiveTarget(null);
      setStatusMsg(`تم استلام البضاعة وتحديث أرصدة المستودع للفاتورة ${receiveTarget.invoiceNumber}.`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استلام البضاعة.');
    } finally {
      setSaving(false);
    }
  };

  const handlePurchaseReturn = async (p: Purchase) => {
    if (p.status === 'returned') return;
    setSaving(true);
    try {
      const retId = makeId('pret');
      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [];
      const itemsOut: ReturnRecord['items'] = [];

      p.items.forEach((it, idx) => {
        if (it.receivedQty <= 0) return;
        itemsOut.push({
          productId: it.productId,
          variantId: it.variantId,
          productName: it.productName,
          quantity: it.receivedQty,
          unitAmount: it.unitCost,
          unitCost: it.unitCost,
          lineTotal: it.receivedQty * it.unitCost,
        });
        const lvlId = buildStockLevelId(p.warehouseId, it.productId, it.variantId);
        const { nextLevel, movement } = applyStockMovement({
          orgId: org.id,
          storeId: p.storeId,
          branchId: p.branchId,
          warehouseId: p.warehouseId,
          productId: it.productId,
          variantId: it.variantId,
          productName: it.productName,
          quantityDelta: -it.receivedQty,
          movementType: 'return',
          employeeId: uid,
          employeeName: actorName,
          referenceId: retId,
          reason: `مرتجع مشتريات للمورد ${p.supplierName}`,
          allowNegativeStock: true,
          existingLevel: levelsMap.get(lvlId),
          movementId: `mov_pret_${retId}_${idx}`,
        });
        ops.push({ subcollection: 'stock_levels', id: nextLevel.id, data: nextLevel as unknown as Record<string, unknown>, isNew: !levelsMap.has(lvlId) });
        ops.push({ subcollection: 'stock_movements', id: movement.id, data: movement as unknown as Record<string, unknown>, isNew: true });
      });

      const retRec: ReturnRecord = {
        id: retId,
        orgId: org.id,
        createdBy: uid,
        returnNumber: `PRET-${Date.now().toString().slice(-6)}`,
        type: 'purchase_return',
        referenceId: p.id,
        referenceNumber: p.invoiceNumber,
        storeId: p.storeId,
        branchId: p.branchId,
        warehouseId: p.warehouseId,
        supplierId: p.supplierId,
        employeeId: uid,
        employeeName: actorName,
        currency: p.currency,
        exchangeRate: p.exchangeRate,
        baseCurrency: p.baseCurrency,
        totalRefund: p.subtotal,
        totalBase: p.totalBase,
        refundMethod: 'debt_credit',
        reason: 'مرتجع مشتريات',
        items: itemsOut,
        returnedAt: new Date().toISOString(),
      };
      ops.push({ subcollection: 'returns', id: retRec.id, data: retRec as unknown as Record<string, unknown>, isNew: true });
      ops.push({ subcollection: 'purchases', id: p.id, data: { ...p, status: 'returned' } as unknown as Record<string, unknown>, isNew: false });

      const sup = suppliers.find((s) => s.id === p.supplierId);
      if (sup) {
        ops.push({
          subcollection: 'suppliers',
          id: sup.id,
          data: { ...sup, balance: Math.max(0, sup.balance - p.remainingDebt) } as unknown as Record<string, unknown>,
          isNew: false,
        });
      }

      await commitAtomicBatchWrites(org.id, ops);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: 'مرتجع مشتريات',
        entityType: 'purchase',
        entityId: p.id,
        details: `مرتجع فاتورة ${p.invoiceNumber}`,
      });
      setStatusMsg(`تم تسجيل مرتجع المشتريات للفاتورة ${p.invoiceNumber}.`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${mode === 'suppliers' ? `${SECTION_ICON_COLORS.suppliers.glassTint} ${SECTION_ICON_COLORS.suppliers.iconText}` : `${SECTION_ICON_COLORS.purchases.glassTint} ${SECTION_ICON_COLORS.purchases.iconText}`} flex items-center justify-center shrink-0`}>
            {mode === 'suppliers' ? <Truck className="w-5 h-5 relative z-10" /> : <ShoppingBag className="w-5 h-5 relative z-10" />}
          </span>
          <div>
            <h1 className="text-2xl font-bold">
              {mode === 'suppliers' ? 'إدارة الموردين والمستحقات' : 'إدارة المشتريات واستلام البضائع'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              {mode === 'suppliers'
                ? 'ملفات الموردين، الأرصدة المستحقة، وسداد الدفعات'
                : 'أوامر الشراء، الاستلام الجزئي والكامل للمخزون، ومرتجع المشتريات'}
            </p>
          </div>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث..."
          className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm w-64"
        />
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      {mode === 'suppliers' ? (
        <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canManageSuppliers && (
            <MotionStaggerItem className="lg:col-span-4 h-fit">
              <form onSubmit={handleSaveSupplier} className="glass-panel rounded-2xl p-5 space-y-3">
                <h2 className="text-base font-bold">إضافة مورد جديد</h2>
                <input type="text" value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="اسم المورد / الشركة *" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
                <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder="الشخص المسؤول" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
                <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="رقم الهاتف" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
                <input type="text" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} placeholder="العنوان" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
                <input type="text" value={supNotes} onChange={(e) => setSupNotes(e.target.value)} placeholder="ملاحظات" className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
                <MotionButton type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity">
                  حفظ المورد
                </MotionButton>
              </form>
            </MotionStaggerItem>
          )}

          <MotionStaggerItem className={`${canManageSuppliers ? 'lg:col-span-8' : 'lg:col-span-12'} glass-panel rounded-2xl p-5 overflow-x-auto`}>
            {filteredSuppliers.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">لا يوجد موردون مضافون بعد.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                    <th className="py-2 text-right">المورد</th>
                    <th className="py-2 text-right">الهاتف</th>
                    <th className="py-2 text-right">المستحقات (عليك)</th>
                    <th className="py-2 text-left">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSuppliers.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-3 font-semibold">{s.name}</td>
                      <td className="py-3 text-xs">{s.phone || '-'}</td>
                      <td className="py-3 tabular-nums font-bold text-amber-500">
                        {formatMoney(s.balance, org.baseCurrency, lang)}
                      </td>
                      <td className="py-3 text-left">
                        {canManageSuppliers && s.balance > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaySupplier(s);
                              setPayAmount(s.balance);
                            }}
                            className="px-3 py-1 rounded-lg bg-[#1CA88A]/15 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#1CA88A]/25 transition"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            تسديد دفعة
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </MotionStaggerItem>
        </MotionStaggerGrid>
      ) : (
        <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canManagePurchases && (
            <MotionStaggerItem className="lg:col-span-5 h-fit">
              <form onSubmit={handleCreatePurchase} className="glass-panel rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold">إنشاء أمر / فاتورة شراء جديدة</h2>
              <div className="grid grid-cols-2 gap-2">
                <select value={purSupplierId || suppliers[0]?.id || ''} onChange={(e) => setPurSupplierId(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-xs">
                  {suppliers.length === 0 ? <option value="">أضف مورداً أولاً</option> : suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select value={purWarehouseId || warehouses[0]?.id || ''} onChange={(e) => setPurWarehouseId(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-xs">
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 space-y-2">
                <p className="text-xs font-semibold">إضافة أصناف للفاتورة</p>
                <div className="grid grid-cols-3 gap-1.5">
                  <select value={lineProdId || products[0]?.id || ''} onChange={(e) => setLineProdId(e.target.value)} className="col-span-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2 py-1.5 text-xs">
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <input type="number" min={1} value={lineQty} onChange={(e) => setLineQty(Number(e.target.value))} placeholder="الكمية" className="rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1.5 text-xs tabular-nums" />
                  <input type="number" step="0.01" value={lineCost || ''} onChange={(e) => setLineCost(Number(e.target.value))} placeholder="التكلفة" className="rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1.5 text-xs tabular-nums" />
                  <button type="button" onClick={handleAddPurchaseLine} className="rounded-lg bg-slate-200 dark:bg-white/10 text-xs font-semibold flex items-center justify-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    إضافة
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {purItems.map((it, i) => (
                    <motion.div
                      key={`${it.productId}_${i}`}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: MOTION_EASE }}
                      className="flex justify-between text-xs pt-1"
                    >
                      <span>{it.productName} × {it.orderedQty}</span>
                      <span className="tabular-nums font-bold">{formatMoney(it.lineTotal, purCurrency, lang)}</span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <select value={purCurrency} onChange={(e) => setPurCurrency(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2 py-2 text-xs">
                  {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
                <input type="number" step="0.01" value={purPaid} onChange={(e) => setPurPaid(Number(e.target.value))} placeholder="المدفوع الآن" className="rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-2 text-xs tabular-nums" />
                <select value={purAccountId || accounts[0]?.id || ''} onChange={(e) => setPurAccountId(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2 py-2 text-xs">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>

              {purPaid > 0 && accounts.find((a) => a.id === (purAccountId || accounts[0]?.id))?.type === 'bank' && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    value={purTransferRef}
                    onChange={(e) => setPurTransferRef(e.target.value)}
                    placeholder="مرجع الحوالة"
                    className="rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-1.5 font-mono-tabular"
                  />
                  <input
                    type="url"
                    dir="ltr"
                    value={purReceiptUrl}
                    onChange={(e) => setPurReceiptUrl(e.target.value)}
                    placeholder="https://... رابط الوصل"
                    className="rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-1.5 text-left"
                  />
                </div>
              )}

              <MotionButton type="submit" disabled={saving || purItems.length === 0} className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50">
                اعتماد فاتورة الشراء
              </MotionButton>
              </form>
            </MotionStaggerItem>
          )}

          <MotionStaggerItem className={`${canManagePurchases ? 'lg:col-span-7' : 'lg:col-span-12'} glass-panel rounded-2xl p-5 overflow-x-auto`}>
            {filteredPurchases.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">لا توجد فواتير شراء مسجلة بعد.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                    <th className="py-2 text-right">الفاتورة</th>
                    <th className="py-2 text-right">المورد</th>
                    <th className="py-2 text-right">الإجمالي</th>
                    <th className="py-2 text-right">الحالة</th>
                    <th className="py-2 text-left">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPurchases.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-3 font-mono-tabular font-semibold">{p.invoiceNumber}</td>
                      <td className="py-3 text-xs">{p.supplierName}</td>
                      <td className="py-3 tabular-nums font-bold">{formatMoney(p.subtotal, p.currency, lang)}</td>
                      <td className="py-3 text-xs">
                        {p.status === 'received' ? 'مستلمة بالكامل' : p.status === 'partial' ? 'استلام جزئي' : p.status === 'returned' ? 'مرتجع' : 'مطلوبة'}
                      </td>
                      <td className="py-3 text-left">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManagePurchases && p.status !== 'received' && p.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => handleOpenReceive(p)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-500 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              استلام
                            </button>
                          )}
                          {canManagePurchases && (p.status === 'received' || p.status === 'partial') && (
                            <button
                              type="button"
                              onClick={() => handlePurchaseReturn(p)}
                              className="px-2.5 py-1 rounded-lg border border-amber-500/40 text-amber-500 text-xs inline-flex items-center gap-1"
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
      )}

      {/* Supplier Payment Modal */}
      <MotionModal
        isOpen={Boolean(paySupplier)}
        onClose={() => setPaySupplier(null)}
        ariaLabel="سداد دفعة للمورد"
      >
        {paySupplier && (
          <form onSubmit={handlePaySupplier} className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-3">
            <h3 className="text-base font-bold">سداد دفعة للمورد: {paySupplier.name}</h3>
            <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm tabular-nums" />
            <select value={payAccountId || accounts[0]?.id || ''} onChange={(e) => setPayAccountId(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, a.currency, lang)})</option>)}
            </select>
            {accounts.find((a) => a.id === (payAccountId || accounts[0]?.id))?.type === 'bank' && (
              <div className="space-y-2 p-3 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#0F6B5B] dark:text-[#7FE0C7]">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>مرجع الحوالة ورابط الوصل (اختياري)</span>
                </div>
                <input
                  type="text"
                  value={payProviderName}
                  onChange={(e) => setPayProviderName(e.target.value)}
                  placeholder="البنك أو المحفظة"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={payTransferRef}
                  onChange={(e) => setPayTransferRef(e.target.value)}
                  placeholder="رقم مرجع الحوالة"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17] px-2.5 py-1.5 font-mono-tabular"
                />
                <input
                  type="url"
                  dir="ltr"
                  value={payReceiptUrl}
                  onChange={(e) => setPayReceiptUrl(e.target.value)}
                  placeholder="https://... رابط الوصل"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17] px-2.5 py-1.5 text-left"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPaySupplier(null)} className="px-3 py-2 rounded-xl border text-xs">إلغاء</button>
              <MotionButton type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold">تأكيد الدفع</MotionButton>
            </div>
          </form>
        )}
      </MotionModal>

      {/* Receive Goods Modal */}
      <MotionModal
        isOpen={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        ariaLabel="استلام بضاعة الفاتورة"
      >
        {receiveTarget && (
          <div className="glass-panel rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-bold">استلام بضاعة الفاتورة {receiveTarget.invoiceNumber}</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {receiveTarget.items.map((it) => {
                const rem = Math.max(0, it.orderedQty - it.receivedQty);
                return (
                  <div key={it.productId} className="flex items-center justify-between text-xs p-2.5 rounded-xl border border-slate-200 dark:border-white/10">
                    <div>
                      <p className="font-semibold">{it.productName}</p>
                      <p className="text-slate-500">مطلوب: {it.orderedQty} · مستلم سابقاً: {it.receivedQty}</p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={rem}
                      value={receiveQtys[it.productId] ?? 0}
                      onChange={(e) => setReceiveQtys((p) => ({ ...p, [it.productId]: Number(e.target.value) }))}
                      className="w-20 rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1 tabular-nums"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReceiveTarget(null)} className="px-3 py-2 rounded-xl border text-xs">إلغاء</button>
              <MotionButton type="button" disabled={saving} onClick={handleConfirmReceive} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                تأكيد الاستلام للمستودع
              </MotionButton>
            </div>
          </div>
        )}
      </MotionModal>
    </div>
  );
};
