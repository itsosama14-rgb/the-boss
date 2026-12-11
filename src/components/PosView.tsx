import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  commitAtomicBatchWrites,
  logAuditEvent,
  makeId,
  saveOrgDoc,
} from '../services/firestoreService';
import { putSyncQueueItem } from '../services/offlineDb';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import {
  AnimatedAlertBanner,
  AnimatedNumber,
  MotionButton,
  MotionModal,
  useCanHover,
} from './MotionPrimitives';
import type {
  AppLang,
  Branch,
  CashSession,
  Category,
  CurrencyConfig,
  Customer,
  EmployeeProfile,
  FinancialAccount,
  Organization,
  PaymentMethodConfig,
  Product,
  ProductVariant,
  Sale,
  SalePaymentSplit,
  StockLevel,
  Store,
  Warehouse,
} from '../types/manager';
import { detectBarcodeFormat, findProductOrVariantByBarcode } from '../utils/barcodeLogic';
import { arabicMatch, formatMoney } from '../utils/i18n';
import { buildStockLevelId } from '../utils/inventoryLogic';
import { createSyncQueueItem } from '../utils/offlineSyncLogic';
import { buildAtomicSaleBundle, type PosCartLine, roundMoney } from '../utils/posLogic';
import { closeCashSession } from '../utils/accountingLogic';
import { CameraScannerModal } from './BarcodeToolsModal';
import { InvoicePreviewModal } from './InvoicePreviewModal';

interface PosViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  activeCashier: EmployeeProfile | null;
  lang: AppLang;
  deviceId: string;
  isOnline: boolean;
  stores: Store[];
  branches: Branch[];
  warehouses: Warehouse[];
  categories: Category[];
  products: Product[];
  variants: ProductVariant[];
  stockLevels: StockLevel[];
  customers: Customer[];
  sales: Sale[];
  currencies: CurrencyConfig[];
  paymentMethods: PaymentMethodConfig[];
  accounts: FinancialAccount[];
  cashSessions: CashSession[];
  selectedStoreId: string;
  selectedBranchId: string;
  allowNegativeStock: boolean;
  canQuickAddProduct: boolean;
  onOfflineSaleRecorded: (bundle: {
    sale: Sale;
    updatedLevels: StockLevel[];
    updatedCustomer?: Customer;
    updatedCashSession?: CashSession;
  }) => void;
  onReload: () => Promise<void>;
}

export const PosView: React.FC<PosViewProps> = ({
  org,
  uid,
  actorName,
  activeCashier,
  lang,
  deviceId,
  isOnline,
  stores,
  branches,
  warehouses,
  categories,
  products,
  variants,
  stockLevels,
  customers,
  sales,
  currencies,
  paymentMethods,
  accounts,
  cashSessions,
  selectedStoreId,
  selectedBranchId,
  allowNegativeStock,
  canQuickAddProduct,
  onOfflineSaleRecorded,
  onReload,
}) => {
  const effectiveStoreId = selectedStoreId || stores[0]?.id || '';
  const effectiveBranchId =
    selectedBranchId || branches.find((b) => b.storeId === effectiveStoreId)?.id || branches[0]?.id || '';
  const effectiveWarehouse =
    warehouses.find((w) => w.branchId === effectiveBranchId) ||
    warehouses.find((w) => w.storeId === effectiveStoreId) ||
    warehouses[0];

  const employeeId = activeCashier?.id || uid;
  const employeeName = activeCashier?.name || actorName;
  const maxDiscountPercent = activeCashier ? activeCashier.maxDiscountPercent : 100;

  const [searchText, setSearchText] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [pricingMode, setPricingMode] = useState<'retail' | 'wholesale'>('retail');
  const [currency, setCurrency] = useState(org.baseCurrency);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [invoiceDiscountPct, setInvoiceDiscountPct] = useState(0);
  const [customerId, setCustomerId] = useState('');
  const [payments, setPayments] = useState<SalePaymentSplit[]>([]);
  const [selectedPayMethodId, setSelectedPayMethodId] = useState(paymentMethods[0]?.id || '');
  const [payAmountInput, setPayAmountInput] = useState<string>('');

  const [cameraOpen, setCameraOpen] = useState(false);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [quickProdName, setQuickProdName] = useState('');
  const [quickProdPrice, setQuickProdPrice] = useState(0);

  const [openingCashInput, setOpeningCashInput] = useState(0);
  const [closingActualInput, setClosingActualInput] = useState(0);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState(false);

  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();

  const openSession = useMemo(
    () =>
      cashSessions.find(
        (cs) => cs.status === 'open' && cs.branchId === effectiveBranchId,
      ) || cashSessions.find((cs) => cs.status === 'open'),
    [cashSessions, effectiveBranchId],
  );

  const levelsMap = useMemo(() => {
    const m = new Map<string, StockLevel>();
    for (const l of stockLevels) m.set(l.id, l);
    return m;
  }, [stockLevels]);

  const activeCurrencyCfg = currencies.find((c) => c.code === currency);
  const exchangeRateToBase = activeCurrencyCfg ? activeCurrencyCfg.rateToBase : 1;

  const visibleProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.isActive) return false;
      if (effectiveStoreId && p.storeId && p.storeId !== effectiveStoreId) return false;
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
      if (searchText.trim()) {
        return (
          arabicMatch(p.name, searchText) ||
          arabicMatch(p.sku, searchText) ||
          arabicMatch(p.barcode, searchText)
        );
      }
      return true;
    });
  }, [products, effectiveStoreId, categoryFilter, searchText]);

  const addProductToCart = (product: Product, variant?: ProductVariant) => {
    setErrorMsg('');
    setCart((prev) => {
      const idx = prev.findIndex(
        (l) => l.product.id === product.id && (l.variant?.id ?? '') === (variant?.id ?? ''),
      );
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { product, variant, quantity: 1, discountPercent: 0 }];
    });
  };

  const handleBarcodeLookup = (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setErrorMsg('');
    const hit = findProductOrVariantByBarcode({ barcode: clean, products, variants });
    if (hit.found && hit.product) {
      addProductToCart(hit.product, hit.variant);
      setStatusMsg(`تمت إضافة (${hit.product.name}${hit.variant ? ` - ${hit.variant.name}` : ''}) للسلة.`);
      setBarcodeInput('');
    } else {
      setUnknownBarcode(clean);
    }
  };

  const handleQuickCreateBarcodeProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unknownBarcode || !quickProdName.trim()) return;
    const prod: Product = {
      id: makeId('prod'),
      orgId: org.id,
      createdBy: uid,
      storeId: effectiveStoreId,
      name: quickProdName.trim(),
      description: 'تسجيل سريع من نقطة البيع',
      sku: `SKU-${Date.now().toString().slice(-6)}`,
      barcode: unknownBarcode,
      barcodeType: detectBarcodeFormat(unknownBarcode),
      categoryId: categories[0]?.id ?? '',
      brand: '',
      purchaseCost: 0,
      retailPrice: Math.max(0, quickProdPrice),
      wholesalePrice: Math.max(0, quickProdPrice),
      taxRate: org.taxRate || 0,
      supplierId: '',
      minStock: 5,
      unit: 'قطعة',
      isActive: true,
      hasVariants: false,
    };
    await saveOrgDoc(org.id, 'products', prod, true);
    addProductToCart(prod);
    setUnknownBarcode(null);
    setQuickProdName('');
    setQuickProdPrice(0);
    await onReload();
  };

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    for (const l of cart) {
      const price = l.variant
        ? pricingMode === 'wholesale'
          ? l.variant.wholesalePrice
          : l.variant.retailPrice
        : pricingMode === 'wholesale'
          ? l.product.wholesalePrice
          : l.product.retailPrice;
      const gross = price * l.quantity;
      const pct = Math.min(100, (l.discountPercent || 0) + invoiceDiscountPct);
      const disc = roundMoney((gross * pct) / 100);
      const taxable = Math.max(0, gross - disc);
      const tax = roundMoney((taxable * (l.product.taxRate || 0)) / 100);
      subtotal = roundMoney(subtotal + gross);
      discountTotal = roundMoney(discountTotal + disc);
      taxTotal = roundMoney(taxTotal + tax);
    }
    const grandTotal = roundMoney(subtotal - discountTotal + taxTotal);
    const paidSum = roundMoney(payments.reduce((s, p) => s + p.amount, 0));
    const remaining = roundMoney(Math.max(0, grandTotal - paidSum));
    return { subtotal, discountTotal, taxTotal, grandTotal, paidSum, remaining };
  }, [cart, pricingMode, invoiceDiscountPct, payments]);

  const activeMethods = paymentMethods.filter((pm) => pm.isActive);

  const handleAddSplitPayment = () => {
    const method = activeMethods.find((m) => m.id === (selectedPayMethodId || activeMethods[0]?.id));
    if (!method) return;
    const amt = Number(payAmountInput) > 0 ? Number(payAmountInput) : cartTotals.remaining;
    if (amt <= 0) return;
    setPayments((prev) => [
      ...prev,
      {
        methodId: method.id,
        methodName: method.nameAr,
        methodType: method.type,
        amount: roundMoney(amt),
      },
    ]);
    setPayAmountInput('');
  };

  const handleOpenCashSession = async () => {
    setErrorMsg('');
    if (!effectiveWarehouse) {
      setErrorMsg('لا يوجد مستودع محدد لفتح الصندوق.');
      return;
    }
    const cs: CashSession = {
      id: makeId('cs'),
      orgId: org.id,
      createdBy: uid,
      storeId: effectiveStoreId,
      branchId: effectiveBranchId,
      deviceId,
      cashierId: employeeId,
      cashierName: employeeName,
      status: 'open',
      openedAt: new Date().toISOString(),
      openingBalance: Math.max(0, openingCashInput),
      cashSalesTotal: 0,
      otherCashIn: 0,
      refundsTotal: 0,
      cashExpensesTotal: 0,
      expectedClosingBalance: Math.max(0, openingCashInput),
    };
    await saveOrgDoc(org.id, 'cash_sessions', cs, true);
    setStatusMsg('تم فتح وردية الصندوق بنجاح.');
    await onReload();
  };

  const handleCloseCashSession = async () => {
    if (!openSession) return;
    try {
      const closed = closeCashSession({
        session: openSession,
        actualClosingBalance: closingActualInput,
      });
      await saveOrgDoc(org.id, 'cash_sessions', closed, false);
      setShowCloseShiftModal(false);
      setStatusMsg(
        `تم إغلاق الصندوق. الفرق: ${formatMoney(closed.difference ?? 0, org.baseCurrency, lang)}`,
      );
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إغلاق الصندوق.');
    }
  };

  const handleCompleteCheckout = async (quickCash = false) => {
    setErrorMsg('');
    setStatusMsg('');
    if (!effectiveWarehouse) {
      setErrorMsg('يرجى تهيئة مستودع للفرع قبل إتمام البيع.');
      return;
    }
    const finalPayments: SalePaymentSplit[] =
      payments.length > 0
        ? payments
        : quickCash
          ? [{ methodId: 'pm_cash', methodName: 'نقداً', methodType: 'cash', amount: cartTotals.grandTotal }]
          : [{ methodId: 'pm_credit', methodName: 'آجل / ذمة', methodType: 'credit', amount: cartTotals.grandTotal }];

    const customerObj = customers.find((c) => c.id === customerId);
    const cashAccount = accounts.find((a) => a.type === 'cash');
    const bankAccount = accounts.find((a) => a.type === 'bank');
    const saleId = makeId('sale');
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;
    const idempotencyKey = `idem_${deviceId}_${saleId}`;

    setSubmitting(true);
    try {
      const bundle = buildAtomicSaleBundle({
        saleId,
        invoiceNumber,
        idempotencyKey,
        existingIdempotencyKeys: new Set(sales.map((s) => s.idempotencyKey)),
        orgId: org.id,
        storeId: effectiveStoreId,
        branchId: effectiveBranchId,
        warehouseId: effectiveWarehouse.id,
        deviceId,
        employeeId,
        employeeName,
        maxDiscountPercent,
        allowNegativeStock,
        pricingMode,
        currency,
        exchangeRateToBase,
        baseCurrency: org.baseCurrency,
        cart,
        invoiceDiscountPercent: invoiceDiscountPct,
        payments: finalPayments,
        customer: customerObj,
        cashSession: openSession,
        cashAccount,
        bankAccount,
        stockLevelsMap: levelsMap,
      });

      if (isOnline) {
        const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
          {
            subcollection: 'sales',
            id: bundle.sale.id,
            data: bundle.sale as unknown as Record<string, unknown>,
            isNew: true,
          },
          ...bundle.updatedLevels.map((lvl) => ({
            subcollection: 'stock_levels',
            id: lvl.id,
            data: lvl as unknown as Record<string, unknown>,
            isNew: !levelsMap.has(lvl.id),
          })),
          ...bundle.movements.map((mov) => ({
            subcollection: 'stock_movements',
            id: mov.id,
            data: mov as unknown as Record<string, unknown>,
            isNew: true,
          })),
          ...bundle.paymentRecords.map((pr) => ({
            subcollection: 'payments',
            id: pr.id,
            data: pr as unknown as Record<string, unknown>,
            isNew: true,
          })),
          ...bundle.updatedAccounts.map((acc) => ({
            subcollection: 'accounts',
            id: acc.id,
            data: acc as unknown as Record<string, unknown>,
            isNew: false,
          })),
        ];

        if (bundle.updatedCustomer) {
          ops.push({
            subcollection: 'customers',
            id: bundle.updatedCustomer.id,
            data: bundle.updatedCustomer as unknown as Record<string, unknown>,
            isNew: false,
          });
        }
        if (bundle.updatedCashSession) {
          ops.push({
            subcollection: 'cash_sessions',
            id: bundle.updatedCashSession.id,
            data: bundle.updatedCashSession as unknown as Record<string, unknown>,
            isNew: false,
          });
        }

        await commitAtomicBatchWrites(org.id, ops);
        await logAuditEvent({
          orgId: org.id,
          actorUid: uid,
          actorName: employeeName,
          action: 'إصدار فاتورة بيع',
          entityType: 'sale',
          entityId: bundle.sale.id,
          details: `فاتورة ${bundle.sale.invoiceNumber} بقيمة ${bundle.sale.totalAmount} ${bundle.sale.currency}`,
        });
        await onReload();
        setStatusMsg(`تم إصدار الفاتورة ${bundle.sale.invoiceNumber} ومزامنتها سحابياً.`);
      } else {
        const offlineSale: Sale = { ...bundle.sale, syncStatus: 'pending_sync' };
        const queueItem = createSyncQueueItem({
          id: makeId('sync'),
          idempotencyKey,
          orgId: org.id,
          deviceId,
          operationType: 'sale',
          payload: { ...bundle, sale: offlineSale },
        });
        await putSyncQueueItem(queueItem);
        onOfflineSaleRecorded({
          sale: offlineSale,
          updatedLevels: bundle.updatedLevels,
          updatedCustomer: bundle.updatedCustomer,
          updatedCashSession: bundle.updatedCashSession,
        });
        setStatusMsg(
          `تم حفظ الفاتورة ${offlineSale.invoiceNumber} محلياً في وضع عدم الاتصال، وستتم مزامنتها تلقائياً عند عودة الإنترنت.`,
        );
      }

      setLastCompletedSale(bundle.sale);
      setCart([]);
      setPayments([]);
      setInvoiceDiscountPct(0);
      setCustomerId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام عملية البيع.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* POS Top Session & Barcode Bar */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.pos.glassTint} ${SECTION_ICON_COLORS.pos.iconText} flex items-center justify-center shrink-0`}>
            <ShoppingCart className="w-4 h-4 relative z-10" />
          </span>
          <h1 className="text-lg font-bold">نقطة البيع السريعة</h1>
          <span className="text-xs text-slate-600 dark:text-[#B8D6CD]">
            · الموظف: <strong>{employeeName}</strong> · المستودع: <strong>{effectiveWarehouse?.name || '-'}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {openSession ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 font-semibold">
                الصندوق مفتوح · المتوقع: {formatMoney(openSession.expectedClosingBalance, org.baseCurrency, lang)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setClosingActualInput(openSession.expectedClosingBalance);
                  setShowCloseShiftModal(true);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 font-medium"
              >
                إغلاق الوردية
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(Number(e.target.value))}
                placeholder="عهدة البداية"
                className="w-24 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2.5 py-1.5 text-xs tabular-nums"
              />
              <MotionButton
                type="button"
                onClick={handleOpenCashSession}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Wallet className="w-3.5 h-3.5" />
                فتح الصندوق
              </MotionButton>
            </div>
          )}
        </div>
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Barcode Scanner + Product Catalog */}
        <div className="lg:col-span-7 space-y-4">
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleBarcodeLookup(barcodeInput);
                }}
                className="flex-1 min-w-[200px] flex gap-1.5"
              >
                <div className="relative flex-1">
                  <ScanBarcode className="w-4 h-4 absolute top-2.5 right-3 text-[#0F6B5B] dark:text-[#7FE0C7]" />
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="امسح الباركود بجهاز USB/Bluetooth واضغط Enter..."
                    className="w-full rounded-xl border border-[#1CA88A]/45 bg-white/90 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-xs font-mono-tabular focus:outline-none focus:border-[#1CA88A]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition"
                >
                  إضافة
                </button>
              </form>

              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition"
              >
                <Camera className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
                كاميرا
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="بحث سريع بالاسم أو SKU..."
                className="flex-1 min-w-[160px] rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-1.5 text-xs"
              />
              <select
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as 'retail' | 'wholesale')}
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-1.5 text-xs"
              >
                <option value="retail">سعر التجزئة</option>
                <option value="wholesale">سعر الجملة</option>
              </select>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-1.5 text-xs"
              >
                {currencies.length > 0
                  ? currencies.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))
                  : <option value={org.baseCurrency}>{org.baseCurrency}</option>}
              </select>
            </div>

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1.5">
              <motion.button
                type="button"
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={() => setCategoryFilter('')}
                className={`relative px-3 py-1 rounded-lg text-xs font-medium ${
                  !categoryFilter
                    ? 'text-white'
                    : 'bg-slate-200/70 dark:bg-white/10'
                }`}
              >
                {!categoryFilter && (
                  <motion.span
                    layoutId="pos-cat-pill"
                    transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] pointer-events-none"
                  />
                )}
                <span className="relative z-10">الكل ({products.filter((p) => p.isActive).length})</span>
              </motion.button>
              {categories.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <motion.button
                    key={cat.id}
                    type="button"
                    whileTap={reduced ? undefined : { scale: 0.96 }}
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`relative px-3 py-1 rounded-lg text-xs font-medium ${
                      active
                        ? 'text-white'
                        : 'bg-slate-200/70 dark:bg-white/10'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="pos-cat-pill"
                        transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] pointer-events-none"
                      />
                    )}
                    <span className="relative z-10">{cat.name}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[54vh] overflow-y-auto pr-1">
            {visibleProducts.map((p) => {
              const lvlId = effectiveWarehouse ? buildStockLevelId(effectiveWarehouse.id, p.id) : '';
              const avail = lvlId ? levelsMap.get(lvlId)?.quantity ?? 0 : 0;
              const price = pricingMode === 'wholesale' ? p.wholesalePrice : p.retailPrice;
              const isLow = avail <= p.minStock;
              return (
                <motion.button
                  key={p.id}
                  type="button"
                  whileHover={canHover && !reduced ? { y: -2, transition: { duration: 0.14, ease: MOTION_EASE } } : undefined}
                  whileTap={reduced ? undefined : { scale: 0.97 }}
                  onClick={() => addProductToCart(p)}
                  className="glass-panel rounded-2xl p-3 text-right hover:border-[#1CA88A] transition-colors flex flex-col justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-bold line-clamp-2">{p.name}</p>
                    <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-[#B8D6CD]">{p.sku}</p>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <span className="font-bold text-[#0F6B5B] dark:text-[#7FE0C7] tabular-nums">
                      {formatMoney(price, org.baseCurrency, lang)}
                    </span>
                    <span className={`tabular-nums inline-flex items-center gap-1 ${isLow ? 'text-amber-500 font-semibold' : 'text-slate-500 dark:text-[#B8D6CD]'}`}>
                      {isLow && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
                      متاح: {avail}
                    </span>
                  </div>
                </motion.button>
              );
            })}
            {visibleProducts.length === 0 && (
              <div className="col-span-full glass-panel rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-[#B8D6CD]">
                لا توجد منتجات متاحة. أضف منتجات من قسم المنتجات للبدء بالبيع.
              </div>
            )}
          </div>
        </div>

        {/* Right: Cart & Multi-Payment Checkout */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
                سلة الفاتورة ({cart.reduce((s, l) => s + l.quantity, 0)})
              </h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setPayments([]);
                  }}
                  className="text-xs text-red-500 hover:underline"
                >
                  تفريغ
                </button>
              )}
            </div>

            {/* Customer */}
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs"
            >
              <option value="">عميل نقدي (بدون حساب ذمم)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (دين حالي: {formatMoney(c.debtBalance, org.baseCurrency, lang)})
                </option>
              ))}
            </select>

            {/* Cart Lines */}
            <div className="max-h-52 overflow-y-auto space-y-2">
              {cart.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  اختر أصنافاً من القائمة أو امسح الباركود لإضافتها للفاتورة.
                </p>
              ) : (
                <AnimatePresence initial={false} mode="popLayout">
                  {cart.map((line, idx) => {
                    const unitP = line.variant
                      ? pricingMode === 'wholesale'
                        ? line.variant.wholesalePrice
                        : line.variant.retailPrice
                      : pricingMode === 'wholesale'
                        ? line.product.wholesalePrice
                        : line.product.retailPrice;
                    return (
                      <motion.div
                        key={`${line.product.id}_${line.variant?.id ?? ''}`}
                        layout={!reduced}
                        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          transition: { duration: reduced ? 0.01 : 0.22, ease: MOTION_EASE },
                        }}
                        exit={
                          reduced
                            ? { opacity: 0, transition: { duration: 0.01 } }
                            : { opacity: 0, scale: 0.94, x: lang === 'ar' ? -14 : 14, transition: { duration: 0.16 } }
                        }
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 space-y-1.5 bg-white/40 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">
                            {line.product.name}
                            {line.variant ? ` (${line.variant.name})` : ''}
                          </span>
                          <motion.button
                            type="button"
                            whileTap={reduced ? undefined : { scale: 0.88 }}
                            aria-label="إزالة الصنف"
                            onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-red-500 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </motion.button>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1.5">
                            <motion.button
                              type="button"
                              whileTap={reduced ? undefined : { scale: 0.88 }}
                              aria-label="إنقاص الكمية"
                              onClick={() =>
                                setCart((prev) =>
                                  prev
                                    .map((l, i) => (i === idx ? { ...l, quantity: l.quantity - 1 } : l))
                                    .filter((l) => l.quantity > 0),
                                )
                              }
                              className="p-1 rounded-lg border border-slate-300 dark:border-white/15"
                            >
                              <Minus className="w-3 h-3" />
                            </motion.button>
                            <motion.span
                              key={line.quantity}
                              initial={reduced ? undefined : { scale: 1.18 }}
                              animate={{ scale: 1 }}
                              transition={{ duration: 0.14 }}
                              className="w-7 text-center font-bold tabular-nums inline-block"
                            >
                              {line.quantity}
                            </motion.span>
                            <motion.button
                              type="button"
                              whileTap={reduced ? undefined : { scale: 0.88 }}
                              aria-label="زيادة الكمية"
                              onClick={() =>
                                setCart((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l)),
                                )
                              }
                              className="p-1 rounded-lg border border-slate-300 dark:border-white/15"
                            >
                              <Plus className="w-3 h-3" />
                            </motion.button>
                          </div>
                          <span className="tabular-nums font-bold">
                            {formatMoney(unitP * line.quantity, currency, lang)}
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>

            {/* Invoice Discount */}
            <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-white/10">
              <span>خصم إضافي (الحد المسموح {maxDiscountPercent}%):</span>
              <input
                type="number"
                min={0}
                max={maxDiscountPercent}
                value={invoiceDiscountPct}
                onChange={(e) => setInvoiceDiscountPct(Math.max(0, Number(e.target.value)))}
                className="w-20 rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2 py-1 text-xs tabular-nums"
              />
            </div>

            {/* Multi-payment Split */}
            {cart.length > 0 && (
              <div className="space-y-2 border-t border-slate-200 dark:border-white/10 pt-2">
                <p className="text-xs font-semibold">تقسيم الدفع (نقدي / بنكي / محلي / آجل)</p>
                <div className="flex gap-1.5">
                  <select
                    value={selectedPayMethodId || activeMethods[0]?.id || ''}
                    onChange={(e) => setSelectedPayMethodId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2 py-1.5 text-xs"
                  >
                    {activeMethods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nameAr}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={payAmountInput}
                    onChange={(e) => setPayAmountInput(e.target.value)}
                    placeholder={String(cartTotals.remaining)}
                    className="w-24 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddSplitPayment}
                    className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-semibold"
                  >
                    إضافة
                  </button>
                </div>
                {payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between text-xs px-2 py-1 rounded-lg bg-slate-200/50 dark:bg-white/5">
                    <span>{p.methodName}</span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-bold">{formatMoney(p.amount, currency, lang)}</span>
                      <button
                        type="button"
                        onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Totals & Actions */}
          <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2.5">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">المجموع:</span>
                <AnimatedNumber
                  value={cartTotals.subtotal}
                  durationMs={280}
                  formatter={(v) => formatMoney(v, currency, lang)}
                />
              </div>
              {cartTotals.discountTotal > 0 && (
                <div className="flex justify-between text-emerald-500">
                  <span>الخصم:</span>
                  <span className="tabular-nums">-{formatMoney(cartTotals.discountTotal, currency, lang)}</span>
                </div>
              )}
              {cartTotals.taxTotal > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">الضريبة:</span>
                  <span className="tabular-nums">{formatMoney(cartTotals.taxTotal, currency, lang)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold pt-1">
                <span>الإجمالي النهائي:</span>
                <AnimatedNumber
                  value={cartTotals.grandTotal}
                  durationMs={300}
                  formatter={(v) => formatMoney(v, currency, lang)}
                  className="text-[#0F6B5B] dark:text-[#7FE0C7]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <MotionButton
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => handleCompleteCheckout(true)}
                className="py-3 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-bold hover:opacity-95 shadow-sm transition disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {payments.length > 0 ? 'إتمام الدفع المقسم' : 'دفع نقدي فوري'}
              </MotionButton>
              <MotionButton
                type="button"
                disabled={submitting || cart.length === 0 || !customerId}
                onClick={() => handleCompleteCheckout(false)}
                className="py-3 rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-400 text-xs font-bold disabled:opacity-40"
              >
                تسجيل آجل (ذمم)
              </MotionButton>
            </div>
          </div>
        </div>
      </div>

      {/* Unknown Barcode Quick-Register Prompt */}
      <MotionModal
        isOpen={Boolean(unknownBarcode)}
        onClose={() => setUnknownBarcode(null)}
        ariaLabel="باركود غير مسجل"
      >
        {unknownBarcode && (
          <div className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-3">
            <h3 className="text-base font-bold">باركود غير مسجل: {unknownBarcode}</h3>
            {canQuickAddProduct ? (
              <form onSubmit={handleQuickCreateBarcodeProduct} className="space-y-3">
                <p className="text-xs text-slate-500">يمكنك تسجيل المنتج فوراً وإضافته للفاتورة:</p>
                <input
                  type="text"
                  value={quickProdName}
                  onChange={(e) => setQuickProdName(e.target.value)}
                  placeholder="اسم المنتج الجديد"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  value={quickProdPrice}
                  onChange={(e) => setQuickProdPrice(Number(e.target.value))}
                  placeholder="سعر البيع"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm tabular-nums"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setUnknownBarcode(null)}
                    className="px-3 py-2 rounded-xl border text-xs"
                  >
                    إلغاء
                  </button>
                  <MotionButton type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1">
                    <UserPlus className="w-3.5 h-3.5" />
                    حفظ وإضافة للسلة
                  </MotionButton>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-red-500">هذا الباركود غير معرف في الكتالوج، وصلاحياتك لا تسمح بإضافة منتجات جديدة.</p>
                <MotionButton
                  type="button"
                  onClick={() => setUnknownBarcode(null)}
                  className="w-full py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs"
                >
                  حسناً
                </MotionButton>
              </div>
            )}
          </div>
        )}
      </MotionModal>

      {/* Close Shift Modal */}
      <MotionModal
        isOpen={Boolean(showCloseShiftModal && openSession)}
        onClose={() => setShowCloseShiftModal(false)}
        ariaLabel="إغلاق وردية الصندوق وجرد النقدية"
      >
        {openSession && (
          <div className="glass-panel rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold">إغلاق وردية الصندوق وجرد النقدية</h3>
            <div className="text-xs space-y-1 bg-slate-200/50 dark:bg-white/5 p-3 rounded-xl">
              <div className="flex justify-between">
                <span>عهدة البداية:</span>
                <span className="tabular-nums">{formatMoney(openSession.openingBalance, org.baseCurrency, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span>المبيعات النقدية:</span>
                <span className="tabular-nums">{formatMoney(openSession.cashSalesTotal, org.baseCurrency, lang)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>الرصيد المتوقع بالدرج:</span>
                <span className="tabular-nums">{formatMoney(openSession.expectedClosingBalance, org.baseCurrency, lang)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs block mb-1">المبلغ النقدي الفعلي المعدود في الدرج:</label>
              <input
                type="number"
                step="0.01"
                value={closingActualInput}
                onChange={(e) => setClosingActualInput(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCloseShiftModal(false)} className="px-3 py-2 rounded-xl border text-xs">
                إلغاء
              </button>
              <MotionButton
                type="button"
                onClick={handleCloseCashSession}
                className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold"
              >
                اعتماد الإغلاق
              </MotionButton>
            </div>
          </div>
        )}
      </MotionModal>

      <CameraScannerModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onDetected={handleBarcodeLookup}
      />

      {lastCompletedSale && (
        <InvoicePreviewModal
          isOpen={true}
          onClose={() => setLastCompletedSale(null)}
          sale={lastCompletedSale}
          org={org}
          customer={customers.find((c) => c.id === lastCompletedSale.customerId)}
          lang={lang}
        />
      )}
    </div>
  );
};
