import React, { useMemo } from 'react';
import { AlertTriangle, Bell, CheckCheck } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { saveOrgDoc } from '../services/supabaseService';
import type {
  CashSession,
  DeviceRecord,
  NavSectionId,
  NotificationItem,
  Organization,
  Product,
  StockLevel,
  SyncQueueItem,
} from '../types/manager';
import { computeExpiringProducts } from '../utils/inventoryLogic';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { buildToastVariants } from '../utils/motionPresets';
import {
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface NotificationsViewProps {
  org: Organization;
  notifications: NotificationItem[];
  products: Product[];
  stockLevels: StockLevel[];
  cashSessions: CashSession[];
  devices: DeviceRecord[];
  syncQueue: SyncQueueItem[];
  onNavigate: (sec: NavSectionId) => void;
  onReload: () => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  org,
  notifications,
  products,
  stockLevels,
  cashSessions,
  devices,
  syncQueue,
  onNavigate,
  onReload,
}) => {
  const reduced = Boolean(useReducedMotion());
  const autoAlerts = useMemo(() => {
    const alerts: Array<{
      id: string;
      title: string;
      message: string;
      severity: 'info' | 'warning' | 'error';
      targetSection: NavSectionId;
    }> = [];

    const qtyByProd = new Map<string, number>();
    for (const l of stockLevels) {
      qtyByProd.set(l.productId, (qtyByProd.get(l.productId) ?? 0) + l.quantity);
    }

    const low = products.filter((p) => p.isActive && (qtyByProd.get(p.id) ?? 0) <= p.minStock);
    if (low.length > 0) {
      alerts.push({
        id: 'auto_low_stock',
        title: `تنبيه نقص مخزون (${low.length} منتج)`,
        message: low
          .slice(0, 4)
          .map((p) => `${p.name} (${qtyByProd.get(p.id) ?? 0})`)
          .join('، '),
        severity: 'warning',
        targetSection: 'inventory',
      });
    }

    const expiring = computeExpiringProducts({ products, stockLevels, withinDays: 30 });
    if (expiring.length > 0) {
      alerts.push({
        id: 'auto_expiring',
        title: `منتجات قريبة الانتهاء (${expiring.length})`,
        message: expiring
          .slice(0, 3)
          .map((e) => `${e.name} (${e.expiryDate})`)
          .join('، '),
        severity: 'warning',
        targetSection: 'inventory',
      });
    }

    const conflicts = syncQueue.filter((q) => q.status === 'conflict' || q.status === 'failed');
    if (conflicts.length > 0) {
      alerts.push({
        id: 'auto_sync_conflict',
        title: `تعارضات أو أخطاء مزامنة (${conflicts.length})`,
        message: 'يوجد عمليات في طابور المزامنة تحتاج لمراجعة المدير.',
        severity: 'error',
        targetSection: 'devices',
      });
    }

    const cashDiffs = cashSessions.filter(
      (cs) => cs.status === 'closed' && Math.abs(cs.difference ?? 0) > 0.01,
    );
    if (cashDiffs.length > 0) {
      alerts.push({
        id: 'auto_cash_diff',
        title: `فروقات إغلاق صندوق (${cashDiffs.length} وردية)`,
        message: cashDiffs
          .slice(0, 3)
          .map((cs) => `${cs.cashierName}: ${cs.difference}`)
          .join('، '),
        severity: 'error',
        targetSection: 'sales',
      });
    }

    const revoked = devices.filter((d) => !d.isActive);
    if (revoked.length > 0) {
      alerts.push({
        id: 'auto_revoked_dev',
        title: `أجهزة مسحوبة الصلاحية (${revoked.length})`,
        message: revoked.map((d) => d.name).join('، '),
        severity: 'info',
        targetSection: 'devices',
      });
    }

    return alerts;
  }, [products, stockLevels, syncQueue, cashSessions, devices]);

  const handleMarkRead = async (n: NotificationItem) => {
    await saveOrgDoc(org.id, 'notifications', { ...n, isRead: true }, false);
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.notifications.glassTint} ${SECTION_ICON_COLORS.notifications.iconText} flex items-center justify-center shrink-0`}>
          <Bell className="w-5 h-5 relative z-10" />
        </span>
        <div>
          <h1 className="text-2xl font-bold">مركز الإشعارات والتنبيهات الفورية</h1>
          <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
            مراقبة حية لنقص المخزون، الصلاحية، تعارضات المزامنة، وفروقات الصندوق
          </p>
        </div>
      </div>

      {/* Live Computed System Alerts */}
      <MotionStaggerGrid className="space-y-6">
      <MotionStaggerItem className="space-y-3">
        <h2 className="text-sm font-bold">التنبيهات النشطة من واقع البيانات</h2>
        {autoAlerts.length === 0 ? (
          <div className="glass-panel rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-[#B8D6CD]">
            لا توجد تنبيهات حرجة حالياً. جميع الأرصدة والعمليات مستقرة.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {autoAlerts.map((a) => (
              <motion.div
                key={a.id}
                variants={buildToastVariants('ar', reduced)}
                initial="initial"
                animate="animate"
                exit="exit"
                className={`glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border ${
                  a.severity === 'error'
                    ? 'border-red-500/40'
                    : a.severity === 'warning'
                      ? 'border-amber-500/40'
                      : 'border-[#1CA88A]/35'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`w-9 h-9 rounded-xl ios-glass-icon flex items-center justify-center shrink-0 mt-0.5 ${
                      a.severity === 'error'
                        ? '!bg-red-500/14 !border-red-500/35 text-red-500'
                        : a.severity === 'warning'
                          ? '!bg-amber-500/15 !border-amber-500/35 text-amber-500'
                          : '!bg-emerald-500/14 !border-emerald-500/35 text-[#0F6B5B] dark:text-[#7FE0C7]'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 relative z-10" />
                  </span>
                  <div>
                    <p className="text-sm font-bold">{a.title}</p>
                    <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">{a.message}</p>
                  </div>
                </div>
                <MotionButton
                  type="button"
                  onClick={() => onNavigate(a.targetSection)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#0F6B5B]/12 dark:bg-[#1CA88A]/18 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-semibold hover:bg-[#0F6B5B]/20 dark:hover:bg-[#1CA88A]/28 transition-colors"
                >
                  فتح القسم
                </MotionButton>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </MotionStaggerItem>

      {/* Saved Notifications */}
      {notifications.length > 0 && (
        <MotionStaggerItem className="space-y-3">
          <h2 className="text-sm font-bold">سجل التنبيهات المحفوظة</h2>
          <AnimatePresence initial={false}>
            {notifications.map((n) => (
              <motion.div
                key={n.id}
                variants={buildToastVariants('ar', reduced)}
                initial="initial"
                animate="animate"
                exit="exit"
                className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className={`text-sm font-bold ${n.isRead ? 'opacity-60' : ''}`}>{n.title}</p>
                  <p className="text-xs text-slate-500">{n.message}</p>
                </div>
                {!n.isRead && (
                  <MotionButton
                    type="button"
                    onClick={() => handleMarkRead(n)}
                    className="px-3 py-1 rounded-lg border text-xs flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    تعليم كمقروء
                  </MotionButton>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </MotionStaggerItem>
      )}
      </MotionStaggerGrid>
    </div>
  );
};
