import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  Clock,
  History,
  PackagePlus,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { commitAtomicBatchWrites, logAuditEvent, makeId } from '../services/firestoreService';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import {
  AnimatedAlertBanner,
  MotionButton,
  StockLevelMeter,
} from './MotionPrimitives';
import type {
  AppLang,
  Branch,
  Organization,
  Product,
  ProductVariant,
  Sale,
  StockCount,
  StockCountItem,
  StockLevel,
  StockMovement,
  StockMovementType,
  StockTransfer,
  Store,
  Warehouse,
} from '../types/manager';
import { formatMoney, MOVEMENT_LABELS } from '../utils/i18n';
import {
  applyStockMovement,
  buildStockLevelId,
  computeExpiringProducts,
  computeSlowMovingProducts,
} from '../utils/inventoryLogic';

interface InventoryViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  stores: Store[];
  branches: Branch[];
  warehouses: Warehouse[];
  products: Product[];
  variants: ProductVariant[];
  stockLevels: StockLevel[];
  stockMovements: StockMovement[];
  stockCounts: StockCount[];
  stockTransfers: StockTransfer[];
  sales: Sale[];
  selectedStoreId: string;
  selectedBranchId: string;
  canManage: boolean;
  allowNegativeStock: boolean;
  onReload: () => Promise<void>;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  org,
  uid,
  actorName,
  lang,
  stores,
  branches,
  warehouses,
  products,
  variants,
  stockLevels,
  stockMovements,
  stockCounts,
  stockTransfers,
  sales,
  selectedStoreId,
  selectedBranchId,
  canManage,
  allowNegativeStock,
  onReload,
}) => {
  const [tab, setTab] = useState<
    'stock' | 'adjust' | 'transfers' | 'counts' | 'alerts' | 'movements'
  >('stock');
  const [warehouseFilter, setWarehouseFilter] = useState(warehouses[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  // Adjustment / Receive / Damage form
  const [adjWarehouseId, setAdjWarehouseId] = useState(warehouses[0]?.id || '');
  const [adjProductId, setAdjProductId] = useState(products[0]?.id || '');
  const [adjType, setAdjType] = useState<StockMovementType>('purchase_receive');
  const [adjQty, setAdjQty] = useState(10);
  const [adjReason, setAdjReason] = useState('');

  // Transfer form
  const [fromWhId, setFromWhId] = useState(warehouses[0]?.id || '');
  const [toWhId, setToWhId] = useState(warehouses[1]?.id || warehouses[0]?.id || '');
  const [transProductId, setTransProductId] = useState(products[0]?.id || '');
  const [transQty, setTransQty] = useState(1);
  const [transNotes, setTransNotes] = useState('');

  // Stock count state
  const [countWhId, setCountWhId] = useState(warehouses[0]?.id || '');
  const [countedMap, setCountedMap] = useState<Record<string, number>>({});

  const visibleWarehouses = useMemo(() => {
    return warehouses.filter((w) => {
      if (selectedStoreId && w.storeId !== selectedStoreId) return false;
      if (selectedBranchId && w.branchId !== selectedBranchId) return false;
      return true;
    });
  }, [warehouses, selectedStoreId, selectedBranchId]);

  const levelsMap = useMemo(() => {
    const m = new Map<string, StockLevel>();
    for (const l of stockLevels) m.set(l.id, l);
    return m;
  }, [stockLevels]);

  const totalValuation = useMemo(() => {
    let costVal = 0;
    let retailVal = 0;
    for (const l of stockLevels) {
      if (warehouseFilter && l.warehouseId !== warehouseFilter) continue;
      if (l.quantity <= 0) continue;
      const prod = products.find((p) => p.id === l.productId);
      const v = l.variantId ? variants.find((vr) => vr.id === l.variantId) : undefined;
      if (!prod) continue;
      costVal += l.quantity * (v?.purchaseCost ?? prod.purchaseCost);
      retailVal += l.quantity * (v?.retailPrice ?? prod.retailPrice);
    }
    return { costVal, retailVal };
  }, [stockLevels, warehouseFilter, products, variants]);

  const expiring = useMemo(
    () => computeExpiringProducts({ products, stockLevels, withinDays: 45 }),
    [products, stockLevels],
  );
  const slowMoving = useMemo(
    () => computeSlowMovingProducts({ products, stockLevels, sales, daysThreshold: 30 }),
    [products, stockLevels, sales],
  );

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const wh = warehouses.find((w) => w.id === (adjWarehouseId || warehouses[0]?.id));
    const prod = products.find((p) => p.id === (adjProductId || products[0]?.id));
    if (!wh || !prod) {
      setErrorMsg('يرجى اختيار المستودع والمنتج.');
      return;
    }
    const sign = adjType === 'damage' || adjType === 'loss' ? -1 : 1;
    const delta = adjType === 'manual_adjustment' ? Number(adjQty) : sign * Math.abs(Number(adjQty));

    setSaving(true);
    try {
      const levelId = buildStockLevelId(wh.id, prod.id);
      const { nextLevel, movement } = applyStockMovement({
        orgId: org.id,
        storeId: wh.storeId,
        branchId: wh.branchId,
        warehouseId: wh.id,
        productId: prod.id,
        productName: prod.name,
        quantityDelta: delta,
        movementType: adjType,
        employeeId: uid,
        employeeName: actorName,
        reason: adjReason,
        allowNegativeStock,
        existingLevel: levelsMap.get(levelId),
        movementId: makeId('mov'),
      });

      await commitAtomicBatchWrites(org.id, [
        { subcollection: 'stock_levels', id: nextLevel.id, data: nextLevel as unknown as Record<string, unknown>, isNew: !levelsMap.has(levelId) },
        { subcollection: 'stock_movements', id: movement.id, data: movement as unknown as Record<string, unknown>, isNew: true },
      ]);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: 'تعديل رصيد مخزون',
        entityType: 'stock',
        entityId: prod.id,
        details: `${prod.name} (${delta > 0 ? `+${delta}` : delta}) في ${wh.name}: ${adjReason}`,
      });
      setAdjReason('');
      setStatusMsg(`تم تحديث رصيد (${prod.name}) بنجاح إلى ${nextLevel.quantity}.`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تعديل المخزون.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const fromWh = warehouses.find((w) => w.id === fromWhId);
    const toWh = warehouses.find((w) => w.id === toWhId);
    const prod = products.find((p) => p.id === (transProductId || products[0]?.id));
    if (!fromWh || !toWh || !prod) {
      setErrorMsg('يرجى تحديد المستودع المصدر والوجهة والمنتج.');
      return;
    }
    if (fromWh.id === toWh.id) {
      setErrorMsg('لا يمكن التحويل إلى نفس المستودع.');
      return;
    }
    const qty = Math.abs(Number(transQty));
    if (qty <= 0) {
      setErrorMsg('الكمية المحولة يجب أن تكون أكبر من صفر.');
      return;
    }

    setSaving(true);
    try {
      const fromId = buildStockLevelId(fromWh.id, prod.id);
      const toId = buildStockLevelId(toWh.id, prod.id);
      const transferId = makeId('trf');

      const outRes = applyStockMovement({
        orgId: org.id,
        storeId: fromWh.storeId,
        branchId: fromWh.branchId,
        warehouseId: fromWh.id,
        destinationWarehouseId: toWh.id,
        productId: prod.id,
        productName: prod.name,
        quantityDelta: -qty,
        movementType: 'transfer_out',
        employeeId: uid,
        employeeName: actorName,
        referenceId: transferId,
        reason: transNotes || `تحويل مخزون إلى ${toWh.name}`,
        allowNegativeStock,
        existingLevel: levelsMap.get(fromId),
        movementId: makeId('mov_out'),
      });

      const inRes = applyStockMovement({
        orgId: org.id,
        storeId: toWh.storeId,
        branchId: toWh.branchId,
        warehouseId: toWh.id,
        productId: prod.id,
        productName: prod.name,
        quantityDelta: qty,
        movementType: 'transfer_in',
        employeeId: uid,
        employeeName: actorName,
        referenceId: transferId,
        reason: transNotes || `تحويل مخزون وارد من ${fromWh.name}`,
        allowNegativeStock: true,
        existingLevel: levelsMap.get(toId),
        movementId: makeId('mov_in'),
      });

      const transferDoc: StockTransfer = {
        id: transferId,
        orgId: org.id,
        createdBy: uid,
        fromStoreId: fromWh.storeId,
        fromBranchId: fromWh.branchId,
        fromWarehouseId: fromWh.id,
        toStoreId: toWh.storeId,
        toBranchId: toWh.branchId,
        toWarehouseId: toWh.id,
        items: [{ productId: prod.id, productName: prod.name, quantity: qty }],
        status: 'completed',
        employeeId: uid,
        employeeName: actorName,
        notes: transNotes || 'تحويل بين الفروع والمستودعات',
      };

      await commitAtomicBatchWrites(org.id, [
        { subcollection: 'stock_levels', id: outRes.nextLevel.id, data: outRes.nextLevel as unknown as Record<string, unknown>, isNew: !levelsMap.has(fromId) },
        { subcollection: 'stock_levels', id: inRes.nextLevel.id, data: inRes.nextLevel as unknown as Record<string, unknown>, isNew: !levelsMap.has(toId) },
        { subcollection: 'stock_movements', id: outRes.movement.id, data: outRes.movement as unknown as Record<string, unknown>, isNew: true },
        { subcollection: 'stock_movements', id: inRes.movement.id, data: inRes.movement as unknown as Record<string, unknown>, isNew: true },
        { subcollection: 'stock_transfers', id: transferDoc.id, data: transferDoc as unknown as Record<string, unknown>, isNew: true },
      ]);
      setStatusMsg(`تم تحويل ${qty} من (${prod.name}) إلى (${toWh.name}) بنجاح.`);
      setTransNotes('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ التحويل.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitStockCount = async () => {
    setErrorMsg('');
    setStatusMsg('');
    const wh = warehouses.find((w) => w.id === (countWhId || warehouses[0]?.id));
    if (!wh) {
      setErrorMsg('يرجى اختيار المستودع للجرد.');
      return;
    }
    const items: StockCountItem[] = [];
    const batchOps: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [];
    const countId = makeId('cnt');

    for (const prod of products) {
      const levelId = buildStockLevelId(wh.id, prod.id);
      const sysQty = levelsMap.get(levelId)?.quantity ?? 0;
      const entered = countedMap[prod.id];
      if (entered === undefined) continue;
      const diff = entered - sysQty;
      items.push({
        productId: prod.id,
        productName: prod.name,
        systemQty: sysQty,
        countedQty: entered,
        difference: diff,
      });
      if (diff !== 0) {
        const res = applyStockMovement({
          orgId: org.id,
          storeId: wh.storeId,
          branchId: wh.branchId,
          warehouseId: wh.id,
          productId: prod.id,
          productName: prod.name,
          quantityDelta: diff,
          movementType: 'stock_count_correction',
          employeeId: uid,
          employeeName: actorName,
          referenceId: countId,
          reason: `تسوية جرد مخزني رقم ${countId}`,
          allowNegativeStock: true,
          existingLevel: levelsMap.get(levelId),
          movementId: makeId('mov_cnt'),
        });
        batchOps.push({
          subcollection: 'stock_levels',
          id: res.nextLevel.id,
          data: res.nextLevel as unknown as Record<string, unknown>,
          isNew: !levelsMap.has(levelId),
        });
        batchOps.push({
          subcollection: 'stock_movements',
          id: res.movement.id,
          data: res.movement as unknown as Record<string, unknown>,
          isNew: true,
        });
      }
    }

    if (items.length === 0) {
      setErrorMsg('أدخل الكمية المعدودة لمنتج واحد على الأقل لاعتماد الجرد.');
      return;
    }

    setSaving(true);
    try {
      const countDoc: StockCount = {
        id: countId,
        orgId: org.id,
        createdBy: uid,
        storeId: wh.storeId,
        branchId: wh.branchId,
        warehouseId: wh.id,
        status: 'completed',
        items,
        employeeId: uid,
        employeeName: actorName,
        completedAt: new Date().toISOString(),
      };
      batchOps.push({
        subcollection: 'stock_counts',
        id: countDoc.id,
        data: countDoc as unknown as Record<string, unknown>,
        isNew: true,
      });
      await commitAtomicBatchWrites(org.id, batchOps);
      setCountedMap({});
      setStatusMsg(`تم اعتماد الجرد (${items.length} صنف) وتسوية الفروقات بنجاح.`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر اعتماد الجرد.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.inventory.glassTint} ${SECTION_ICON_COLORS.inventory.iconText} flex items-center justify-center shrink-0`}>
            <Boxes className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">{lang === 'ar' ? 'إدارة المخزون والمستودعات' : 'Inventory & Warehouses'}</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              تقييم المخزون الفعلي، التحويل بين الفروع، الجرد، التالف والمفقود، وسجل الحركات الموثق
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="glass-panel rounded-xl px-3.5 py-2">
            <span className="text-slate-600 dark:text-[#B8D6CD]">قيمة المخزون بالتكلفة: </span>
            <strong className="tabular-nums">{formatMoney(totalValuation.costVal, org.baseCurrency, lang)}</strong>
          </div>
          <div className="glass-panel rounded-xl px-3.5 py-2">
            <span className="text-slate-600 dark:text-[#B8D6CD]">بسعر البيع: </span>
            <strong className="tabular-nums text-[#0F6B5B] dark:text-[#7FE0C7]">{formatMoney(totalValuation.retailVal, org.baseCurrency, lang)}</strong>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0F3D36]/80 w-fit">
        {(
          [
            { id: 'stock', label: 'الأرصدة الحالية', icon: Boxes },
            { id: 'adjust', label: 'استلام / تعديل / تالف', icon: PackagePlus },
            { id: 'transfers', label: `التحويلات (${stockTransfers.length})`, icon: ArrowLeftRight },
            { id: 'counts', label: `الجرد (${stockCounts.length})`, icon: ClipboardCheck },
            { id: 'alerts', label: `منتهي وبطيء (${expiring.length + slowMoving.length})`, icon: Clock },
            { id: 'movements', label: `الحركات (${stockMovements.length})`, icon: History },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <motion.button
              key={t.id}
              type="button"
              whileTap={reduced ? undefined : { scale: 0.96 }}
              onClick={() => setTab(t.id)}
              className={`relative px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                active
                  ? 'text-white'
                  : 'text-slate-700 dark:text-[#B8D6CD] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="inventory-tab-pill"
                  transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm pointer-events-none"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{t.label}</span>
            </motion.button>
          );
        })}
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={
            reduced
              ? { opacity: 1, transition: { duration: 0.01 } }
              : { opacity: 1, y: 0, transition: { duration: 0.24, ease: MOTION_EASE } }
          }
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0.01 } }
              : { opacity: 0, y: -4, transition: { duration: 0.14, ease: MOTION_EASE } }
          }
        >
      {tab === 'stock' && (
        <div className="glass-panel rounded-2xl p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs"
            >
              <option value="">كل المستودعات</option>
              {visibleWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({branches.find((b) => b.id === w.branchId)?.name || ''})
                </option>
              ))}
            </select>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                <th className="py-2 text-right">المنتج</th>
                <th className="py-2 text-right">المتجر / المستودع</th>
                <th className="py-2 text-right">الكمية المتاحة</th>
                <th className="py-2 text-right">الحد الأدنى</th>
                <th className="py-2 text-left">قيمة التكلفة</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const matchingLevels = stockLevels.filter(
                  (l) => l.productId === p.id && (!warehouseFilter || l.warehouseId === warehouseFilter),
                );
                const qty = matchingLevels.reduce((s, l) => s + l.quantity, 0);
                const whName = warehouseFilter
                  ? warehouses.find((w) => w.id === warehouseFilter)?.name
                  : stores.find((s) => s.id === p.storeId)?.name || 'كل المستودعات';
                return (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-medium">{p.name}</td>
                    <td className="py-3 text-xs text-slate-500 dark:text-[#B8D6CD]">{whName}</td>
                    <td className="py-3">
                      <div className="space-y-1">
                        <div className={`font-bold tabular-nums flex items-center gap-1.5 ${qty <= p.minStock ? 'text-amber-500' : 'text-emerald-500'}`}>
                          {qty <= p.minStock && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                          <span>{qty} {p.unit}</span>
                        </div>
                        <StockLevelMeter currentQty={qty} minStock={p.minStock} lang={lang} />
                      </div>
                    </td>
                    <td className="py-3 text-xs tabular-nums">{p.minStock}</td>
                    <td className="py-3 text-left text-xs tabular-nums">
                      {formatMoney(qty * p.purchaseCost, org.baseCurrency, lang)}
                    </td>
                  </tr>
                );
              })}
              {products.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    لا توجد منتجات مضافة لعرض أرصدتها بعد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'adjust' && canManage && (
        <form onSubmit={handleAdjustStock} className="max-w-xl glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold">استلام بضاعة / تعديل يدوي / تسجيل تالف ومفقود</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={adjWarehouseId || warehouses[0]?.id || ''}
              onChange={(e) => setAdjWarehouseId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              value={adjProductId || products[0]?.id || ''}
              onChange={(e) => setAdjProductId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={adjType}
              onChange={(e) => setAdjType(e.target.value as StockMovementType)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              <option value="purchase_receive">استلام بضاعة (+)</option>
              <option value="manual_adjustment">تعديل رصيد يدوي (+/-)</option>
              <option value="damage">بضاعة تالفة (-)</option>
              <option value="loss">بضاعة مفقودة (-)</option>
            </select>
            <input
              type="number"
              value={adjQty}
              onChange={(e) => setAdjQty(Number(e.target.value))}
              placeholder="الكمية"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <input
            type="text"
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            placeholder="سبب التعديل / التوريد (إلزامي للتدقيق) *"
            className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
          />
          <MotionButton
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold"
          >
            {saving ? 'جارٍ التنفيذ...' : 'اعتماد حركة المخزون'}
          </MotionButton>
        </form>
      )}

      {tab === 'transfers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canManage && (
            <form onSubmit={handleTransfer} className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-3 h-fit">
              <h2 className="text-base font-bold">تحويل بضاعة بين المستودعات / الفروع</h2>
              <label className="text-xs block">من مستودع</label>
              <select
                value={fromWhId}
                onChange={(e) => setFromWhId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <label className="text-xs block">إلى مستودع</label>
              <select
                value={toWhId}
                onChange={(e) => setToWhId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <select
                value={transProductId || products[0]?.id || ''}
                onChange={(e) => setTransProductId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={transQty}
                onChange={(e) => setTransQty(Number(e.target.value))}
                placeholder="الكمية المحولة"
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
              <input
                type="text"
                value={transNotes}
                onChange={(e) => setTransNotes(e.target.value)}
                placeholder="ملاحظات التحويل"
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
              />
              <MotionButton
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold"
              >
                تنفيذ التحويل
              </MotionButton>
            </form>
          )}

          <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-2">
            <h3 className="text-sm font-bold">سجل التحويلات المخزنية</h3>
            {stockTransfers.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">لا توجد تحويلات مسجلة بعد.</p>
            ) : (
              stockTransfers.map((tr) => (
                <div key={tr.id} className="p-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs flex justify-between">
                  <div>
                    <p className="font-semibold">
                      {warehouses.find((w) => w.id === tr.fromWarehouseId)?.name} ←{' '}
                      {warehouses.find((w) => w.id === tr.toWarehouseId)?.name}
                    </p>
                    <p className="text-slate-500">
                      {tr.items.map((i) => `${i.productName} (${i.quantity})`).join('، ')} · {tr.employeeName}
                    </p>
                  </div>
                  <span className="font-semibold text-emerald-500">مكتمل</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'counts' && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={countWhId || warehouses[0]?.id || ''}
              onChange={(e) => setCountWhId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  جرد مستودع: {w.name}
                </option>
              ))}
            </select>
            {canManage && (
              <MotionButton
                type="button"
                disabled={saving}
                onClick={handleSubmitStockCount}
                className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold"
              >
                اعتماد الجرد وتسوية الفروقات
              </MotionButton>
            )}
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500">
                <th className="py-2 text-right">المنتج</th>
                <th className="py-2 text-right">الرصيد الدفتري</th>
                <th className="py-2 text-right">الكمية الفعلية المعدودة</th>
                <th className="py-2 text-left">الفرق</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const sys = levelsMap.get(buildStockLevelId(countWhId || warehouses[0]?.id || '', p.id))?.quantity ?? 0;
                const val = countedMap[p.id];
                const diff = val === undefined ? 0 : val - sys;
                return (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-2.5 font-medium">{p.name}</td>
                    <td className="py-2.5 tabular-nums">{sys}</td>
                    <td className="py-2.5">
                      <input
                        type="number"
                        value={val ?? ''}
                        onChange={(e) =>
                          setCountedMap((prev) => ({
                            ...prev,
                            [p.id]: e.target.value === '' ? sys : Number(e.target.value),
                          }))
                        }
                        placeholder={String(sys)}
                        className="w-24 rounded-lg border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2.5 py-1 text-xs tabular-nums"
                      />
                    </td>
                    <td className={`py-2.5 text-left font-bold tabular-nums ${diff === 0 ? '' : diff > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                      {diff > 0 ? `+${diff}` : diff}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2 text-amber-500">
              <AlertTriangle className="w-4 h-4" />
              منتجات قريبة الانتهاء أو منتهية الصلاحية ({expiring.length})
            </h2>
            {expiring.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد منتجات قريبة الانتهاء خلال 45 يوماً.</p>
            ) : (
              expiring.map((e) => (
                <div key={e.productId} className="flex justify-between text-xs p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5">
                  <span>{e.name} ({e.expiryDate})</span>
                  <span className="font-bold tabular-nums">
                    {e.daysRemaining <= 0 ? 'منتهي' : `متبقي ${e.daysRemaining} يوم`} · {e.qty} قطعة
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
              الأصناف الراكدة / بطيئة الحركة (30+ يوم) ({slowMoving.length})
            </h2>
            {slowMoving.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد أصناف راكدة.</p>
            ) : (
              slowMoving.map((s) => (
                <div key={s.productId} className="flex justify-between text-xs p-2.5 rounded-xl border border-slate-200 dark:border-white/10">
                  <span>{s.name}</span>
                  <span className="tabular-nums font-medium">
                    الرصيد: {s.currentQty} · {s.lastSoldAt ? `آخر بيع ${s.lastSoldAt.slice(0, 10)}` : 'لم يُبع بعد'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                <th className="py-2 text-right">التاريخ</th>
                <th className="py-2 text-right">المنتج</th>
                <th className="py-2 text-right">النوع</th>
                <th className="py-2 text-right">الكمية</th>
                <th className="py-2 text-right">الرصيد بعد</th>
                <th className="py-2 text-right">الموظف</th>
                <th className="py-2 text-right">السبب</th>
              </tr>
            </thead>
            <tbody>
              {[...stockMovements]
                .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                .slice(0, 100)
                .map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-2.5 font-mono-tabular">{m.occurredAt.replace('T', ' ').slice(0, 16)}</td>
                    <td className="py-2.5 font-medium">{m.productName}</td>
                    <td className="py-2.5">{MOVEMENT_LABELS[m.movementType]?.ar || m.movementType}</td>
                    <td className={`py-2.5 font-bold tabular-nums ${m.quantityDelta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="py-2.5 tabular-nums">{m.newQty}</td>
                    <td className="py-2.5">{m.employeeName}</td>
                    <td className="py-2.5 text-slate-500">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
