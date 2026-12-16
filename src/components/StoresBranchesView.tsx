import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Building2, MapPin, Plus, Warehouse as WarehouseIcon } from 'lucide-react';
import { makeId, saveOrgDoc } from '../services/firestoreService';
import type { Branch, Organization, Store, Warehouse } from '../types/manager';
import { CURRENCY_CATALOG } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface StoresBranchesViewProps {
  org: Organization;
  uid: string;
  stores: Store[];
  branches: Branch[];
  warehouses: Warehouse[];
  onReload: () => Promise<void>;
  onOpenNewOrgWizard: () => void;
}

export const StoresBranchesView: React.FC<StoresBranchesViewProps> = ({
  org,
  uid,
  stores,
  branches,
  warehouses,
  onReload,
  onOpenNewOrgWizard,
}) => {
  const [tab, setTab] = useState<'stores' | 'branches' | 'warehouses'>('stores');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  // Store form
  const [storeName, setStoreName] = useState('');
  const [storeCode, setStoreCode] = useState('');
  const [storeCurrency, setStoreCurrency] = useState(org.baseCurrency);
  const [storePhone, setStorePhone] = useState('');
  const [storeAddress, setStoreAddress] = useState('');

  // Branch form
  const [branchStoreId, setBranchStoreId] = useState(stores[0]?.id ?? '');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');

  // Warehouse form
  const [whBranchId, setWhBranchId] = useState(branches[0]?.id ?? '');
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');

  const handleAddStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!storeName.trim()) {
      setErrorMsg('يرجى إدخال اسم المتجر.');
      return;
    }
    setSaving(true);
    try {
      const store: Store = {
        id: makeId('store'),
        orgId: org.id,
        createdBy: uid,
        name: storeName.trim(),
        code: storeCode.trim() || `STR-${stores.length + 1}`,
        baseCurrency: storeCurrency,
        phone: storePhone.trim(),
        address: storeAddress.trim(),
        isActive: true,
      };
      await saveOrgDoc(org.id, 'stores', store, true);
      setStoreName('');
      setStoreCode('');
      setStorePhone('');
      setStoreAddress('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة المتجر.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const targetStore = branchStoreId || stores[0]?.id;
    if (!targetStore || !branchName.trim()) {
      setErrorMsg('يرجى اختيار المتجر وإدخال اسم الفرع.');
      return;
    }
    setSaving(true);
    try {
      const branch: Branch = {
        id: makeId('branch'),
        orgId: org.id,
        createdBy: uid,
        storeId: targetStore,
        name: branchName.trim(),
        code: branchCode.trim() || `BR-${branches.length + 1}`,
        phone: branchPhone.trim(),
        address: branchAddress.trim(),
        isMain: branches.length === 0,
        isActive: true,
      };
      await saveOrgDoc(org.id, 'branches', branch, true);
      setBranchName('');
      setBranchCode('');
      setBranchAddress('');
      setBranchPhone('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة الفرع.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const targetBranch = branches.find((b) => b.id === (whBranchId || branches[0]?.id));
    if (!targetBranch || !whName.trim()) {
      setErrorMsg('يرجى اختيار الفرع وإدخال اسم المستودع.');
      return;
    }
    setSaving(true);
    try {
      const wh: Warehouse = {
        id: makeId('wh'),
        orgId: org.id,
        createdBy: uid,
        storeId: targetBranch.storeId,
        branchId: targetBranch.id,
        name: whName.trim(),
        code: whCode.trim() || `WH-${warehouses.length + 1}`,
        isDefault: warehouses.length === 0,
        isActive: true,
      };
      await saveOrgDoc(org.id, 'warehouses', wh, true);
      setWhName('');
      setWhCode('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة المستودع.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (
    sub: 'stores' | 'branches' | 'warehouses',
    item: Store | Branch | Warehouse,
  ) => {
    await saveOrgDoc(org.id, sub, { ...item, isActive: !item.isActive }, false);
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.stores.glassTint} ${SECTION_ICON_COLORS.stores.iconText} flex items-center justify-center shrink-0`}>
            <Building2 className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">المتاجر والفروع والمستودعات</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              إدارة الهيكل التجاري لمنشأة {org.name} مع عملة أساسية مستقلة لكل متجر
            </p>
          </div>
        </div>
        <MotionButton
          type="button"
          onClick={onOpenNewOrgWizard}
          className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          تأسيس منشأة إضافية
        </MotionButton>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0F3D36]/80 w-fit">
        {(
          [
            { id: 'stores', label: `المتاجر (${stores.length})`, icon: Building2 },
            { id: 'branches', label: `الفروع (${branches.length})`, icon: MapPin },
            { id: 'warehouses', label: `المستودعات (${warehouses.length})`, icon: WarehouseIcon },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                active
                  ? 'text-white'
                  : 'text-slate-700 dark:text-[#B8D6CD] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="stores-tab-pill"
                  transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                  className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm pointer-events-none"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" />

      <motion.div
        key={tab}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
      >
      {tab === 'stores' && (
        <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <MotionStaggerItem className="lg:col-span-4 h-fit">
            <form onSubmit={handleAddStore} className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold">إضافة متجر جديد</h2>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="اسم المتجر"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={storeCode}
                onChange={(e) => setStoreCode(e.target.value)}
                placeholder="الرمز (STR-02)"
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
              />
              <select
                value={storeCurrency}
                onChange={(e) => setStoreCurrency(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
              >
                {CURRENCY_CATALOG.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={storePhone}
              onChange={(e) => setStorePhone(e.target.value)}
              placeholder="رقم الهاتف"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={storeAddress}
              onChange={(e) => setStoreAddress(e.target.value)}
              placeholder="العنوان"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <MotionButton
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition-opacity"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ المتجر'}
            </MotionButton>
            </form>
          </MotionStaggerItem>

          <MotionStaggerItem className="lg:col-span-8 glass-panel rounded-2xl p-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                  <th className="py-2 text-right">المتجر</th>
                  <th className="py-2 text-right">الرمز</th>
                  <th className="py-2 text-right">العملة</th>
                  <th className="py-2 text-right">العنوان</th>
                  <th className="py-2 text-left">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {stores.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-semibold">{s.name}</td>
                    <td className="py-3 font-mono-tabular text-xs">{s.code}</td>
                    <td className="py-3 text-xs">{s.baseCurrency}</td>
                    <td className="py-3 text-xs text-slate-500 dark:text-[#B8D6CD]">{s.address || '—'}</td>
                    <td className="py-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleActive('stores', s)}
                        className={`text-xs font-medium ${
                          s.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                        }`}
                      >
                        {s.isActive ? 'نشط (تعطيل)' : 'معطل (تفعيل)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </MotionStaggerItem>
        </MotionStaggerGrid>
      )}

      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddBranch} className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-bold">إضافة فرع جديد</h2>
            <select
              value={branchStoreId || stores[0]?.id || ''}
              onChange={(e) => setBranchStoreId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  المتجر: {s.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="اسم الفرع"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              placeholder="الرمز (BR-02)"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={branchPhone}
              onChange={(e) => setBranchPhone(e.target.value)}
              placeholder="الهاتف"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={branchAddress}
              onChange={(e) => setBranchAddress(e.target.value)}
              placeholder="العنوان"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ الفرع'}
            </button>
          </form>

          <div className="lg:col-span-8 glass-panel rounded-2xl p-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                  <th className="py-2 text-right">الفرع</th>
                  <th className="py-2 text-right">المتجر</th>
                  <th className="py-2 text-right">الرمز</th>
                  <th className="py-2 text-left">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-semibold">{b.name}</td>
                    <td className="py-3 text-xs">{stores.find((s) => s.id === b.storeId)?.name || '—'}</td>
                    <td className="py-3 font-mono-tabular text-xs">{b.code}</td>
                    <td className="py-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleActive('branches', b)}
                        className={`text-xs font-medium ${
                          b.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                        }`}
                      >
                        {b.isActive ? 'نشط (تعطيل)' : 'معطل (تفعيل)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'warehouses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddWarehouse} className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-bold">إضافة مستودع جديد</h2>
            <select
              value={whBranchId || branches[0]?.id || ''}
              onChange={(e) => setWhBranchId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  الفرع: {b.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="اسم المستودع"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={whCode}
              onChange={(e) => setWhCode(e.target.value)}
              placeholder="الرمز (WH-02)"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ المستودع'}
            </button>
          </form>

          <div className="lg:col-span-8 glass-panel rounded-2xl p-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                  <th className="py-2 text-right">المستودع</th>
                  <th className="py-2 text-right">الفرع</th>
                  <th className="py-2 text-right">الرمز</th>
                  <th className="py-2 text-left">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {warehouses.map((w) => (
                  <tr key={w.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="py-3 font-semibold">{w.name}</td>
                    <td className="py-3 text-xs">{branches.find((b) => b.id === w.branchId)?.name || '—'}</td>
                    <td className="py-3 font-mono-tabular text-xs">{w.code}</td>
                    <td className="py-3 text-left">
                      <button
                        type="button"
                        onClick={() => toggleActive('warehouses', w)}
                        className={`text-xs font-medium ${
                          w.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                        }`}
                      >
                        {w.isActive ? 'نشط (تعطيل)' : 'معطل (تفعيل)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </motion.div>
    </div>
  );
};
