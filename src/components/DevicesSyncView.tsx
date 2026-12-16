import React, { useState } from 'react';
import {
  AlertTriangle,
  Laptop,
  Plus,
  RefreshCw,
  ShieldOff,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { logAuditEvent, makeId, saveOrgDoc } from '../services/firestoreService';
import type {
  AppLang,
  Branch,
  DeviceRecord,
  Organization,
  Store,
  SyncQueueItem,
} from '../types/manager';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface DevicesSyncViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  currentDeviceId: string;
  isOnline: boolean;
  stores: Store[];
  branches: Branch[];
  devices: DeviceRecord[];
  syncQueue: SyncQueueItem[];
  onSyncNow: () => Promise<void>;
  onResolveConflictForce: (item: SyncQueueItem) => Promise<void>;
  onDiscardSyncItem: (itemId: string) => Promise<void>;
  onReload: () => Promise<void>;
}

export const DevicesSyncView: React.FC<DevicesSyncViewProps> = ({
  org,
  uid,
  actorName,
  currentDeviceId,
  isOnline,
  stores,
  branches,
  devices,
  syncQueue,
  onSyncNow,
  onResolveConflictForce,
  onDiscardSyncItem,
  onReload,
}) => {
  const [devName, setDevName] = useState('');
  const [devType, setDevType] = useState<DeviceRecord['deviceType']>('android_phone');
  const [storeId, setStoreId] = useState(stores[0]?.id || '');
  const [branchId, setBranchId] = useState(branches[0]?.id || '');
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devName.trim()) return;
    const rec: DeviceRecord = {
      id: makeId('dev'),
      orgId: org.id,
      createdBy: uid,
      name: devName.trim(),
      deviceType: devType,
      storeId: storeId || stores[0]?.id || '',
      branchId: branchId || branches[0]?.id || '',
      isActive: true,
      revokedAt: null,
      lastSyncAt: new Date().toISOString(),
      connectionStatus: 'online',
      pendingOpsCount: 0,
    };
    await saveOrgDoc(org.id, 'devices', rec, true);
    setDevName('');
    setStatusMsg(`تم تسجيل الجهاز (${rec.name}) وربطه بالفرع.`);
    await onReload();
  };

  const handleToggleRevoke = async (dev: DeviceRecord) => {
    const nextActive = !dev.isActive;
    await saveOrgDoc(
      org.id,
      'devices',
      {
        ...dev,
        isActive: nextActive,
        revokedAt: nextActive ? null : new Date().toISOString(),
      },
      false,
    );
    await logAuditEvent({
      orgId: org.id,
      actorUid: uid,
      actorName,
      action: nextActive ? 'إعادة تفعيل جهاز' : 'سحب صلاحية جهاز',
      entityType: 'device',
      entityId: dev.id,
      details: dev.name,
    });
    await onReload();
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
      setStatusMsg('اكتملت محاولة المزامنة مع السحابة.');
    } finally {
      setSyncing(false);
    }
  };

  const deviceIcon = (t: DeviceRecord['deviceType']) => {
    const icon =
      t === 'android_phone' ? (
        <Smartphone className="w-4 h-4" />
      ) : t === 'warehouse_tablet' ? (
        <Tablet className="w-4 h-4" />
      ) : (
        <Laptop className="w-4 h-4" />
      );
    return (
      <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${SECTION_ICON_COLORS.devices.glassTint} ${SECTION_ICON_COLORS.devices.iconText} flex items-center justify-center shrink-0`}>
        {icon}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.devices.glassTint} ${SECTION_ICON_COLORS.devices.iconText} flex items-center justify-center shrink-0`}>
            <Laptop className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">إدارة الأجهزة والمزامنة السحابية</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              ربط أجهزة أندرويد والكمبيوتر ونقاط البيع، سحب الصلاحية، ومراقبة طابور العمليات غير المتصلة
            </p>
          </div>
        </div>

        <MotionButton
          type="button"
          onClick={handleManualSync}
          disabled={syncing || !isOnline}
          className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50 shadow-sm hover:opacity-95 transition-opacity"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          مزامنة الآن ({syncQueue.length} بانتظار الرفع)
        </MotionButton>
      </div>

      <AnimatedAlertBanner message={statusMsg} tone="status" />

      {/* Offline Sync Queue & Conflict Resolution */}
      {syncQueue.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-3 border border-amber-500/30">
          <h2 className="text-base font-bold flex items-center gap-2 text-amber-500">
            <AlertTriangle className="w-4 h-4" />
            طابور المزامنة المحلية وتعارضات المخزون ({syncQueue.length})
          </h2>
          <div className="space-y-2">
            {syncQueue.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs"
              >
                <div>
                  <p className="font-semibold">
                    {item.operationType === 'sale' ? 'فاتورة بيع غير متصلة' : item.operationType} ·{' '}
                    <span className="font-mono-tabular">{item.idempotencyKey}</span>
                  </p>
                  <p className="text-slate-500">
                    الحالة: <strong>{item.status}</strong> · المحاولات: {item.retryCount}
                  </p>
                  {item.conflictReason && (
                    <p className="text-red-500 font-semibold mt-1">{item.conflictReason}</p>
                  )}
                  {item.errorMessage && (
                    <p className="text-amber-500 mt-1">{item.errorMessage}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {item.status === 'conflict' && (
                    <button
                      type="button"
                      onClick={() => onResolveConflictForce(item)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
                    >
                      اعتماد المزامنة (السماح للمدير)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDiscardSyncItem(item.id)}
                    className="px-3 py-1.5 rounded-lg border border-red-500/40 text-red-500"
                  >
                    إلغاء وحذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionStaggerItem className="lg:col-span-4 h-fit">
          <form onSubmit={handleRegisterDevice} className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
              تسجيل جهاز جديد
            </h2>
            <input
              type="text"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
              placeholder="اسم الجهاز (مثال: جوال كاشير الفرع الأول)"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <select
              value={devType}
              onChange={(e) => setDevType(e.target.value as DeviceRecord['deviceType'])}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              <option value="android_phone">هاتف أندرويد (PWA)</option>
              <option value="pos_terminal">جهاز نقطة بيع (POS)</option>
              <option value="desktop">جهاز كمبيوتر / لابتوب</option>
              <option value="warehouse_tablet">تابلت مستودع</option>
            </select>
            <select
              value={storeId || stores[0]?.id || ''}
              onChange={(e) => setStoreId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={branchId || branches[0]?.id || ''}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <MotionButton type="submit" className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity">
              تسجيل الجهاز
            </MotionButton>
          </form>
        </MotionStaggerItem>

        <MotionStaggerItem className="lg:col-span-8 glass-panel rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold">الأجهزة المسجلة ({devices.length})</h2>
          {devices.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/10"
            >
              <div className="flex items-center gap-3">
                {deviceIcon(d.deviceType)}
                <div>
                  <p className="text-sm font-bold">
                    {d.name}{' '}
                    {d.id === currentDeviceId && (
                      <span className="text-[11px] text-[#0F6B5B] dark:text-[#7FE0C7] font-medium">(هذا الجهاز الحالي)</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {branches.find((b) => b.id === d.branchId)?.name || '-'} · آخر مزامنة{' '}
                    <span className="font-mono-tabular">{d.lastSyncAt.slice(0, 16).replace('T', ' ')}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-semibold ${d.isActive ? 'text-emerald-500' : 'text-red-500'}`}>
                  {d.isActive ? 'مصرح' : 'مسحوب الصلاحية'}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleRevoke(d)}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-white/15 text-xs flex items-center gap-1"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  {d.isActive ? 'سحب الصلاحية' : 'تفعيل'}
                </button>
              </div>
            </div>
          ))}
        </MotionStaggerItem>
      </MotionStaggerGrid>
    </div>
  );
};
