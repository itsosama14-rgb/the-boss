import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Eye, RefreshCw, Search, WifiOff } from 'lucide-react';
import { auth, logOut, testConnection } from './lib/firebase';
import {
  commitAtomicBatchWrites,
  DEFAULT_DESIGN_CONFIG,
  ensureUserProfile,
  fetchOrganizationBundle,
  listUserOrganizations,
  updateUserPreferences,
} from './services/firestoreService';
import {
  getOfflineSyncQueue,
  getOrCreateLocalDeviceId,
  loadOrgCacheSnapshot,
  putSyncQueueItem,
  removeSyncQueueItem,
  saveOrgCacheSnapshot,
} from './services/offlineDb';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  AppLang,
  AuditLogRecord,
  BarcodeRecord,
  Branch,
  CashSession,
  Category,
  CurrencyConfig,
  Customer,
  DesignConfig,
  DeviceRecord,
  EmployeeProfile,
  ExpenseRecord,
  FinancialAccount,
  NavSectionId,
  NotificationItem,
  Organization,
  OrganizationMember,
  OrgLink,
  PaymentMethodConfig,
  PaymentRecord,
  Product,
  ProductVariant,
  Purchase,
  ReturnRecord,
  RoleDefinition,
  Sale,
  StockCount,
  StockLevel,
  StockMovement,
  StockTransfer,
  Store,
  Supplier,
  SyncQueueItem,
  ThemeMode,
  UserProfile,
  Warehouse,
} from './types/manager';
import { detectOfflineSaleConflict, markSyncItemRetry } from './utils/offlineSyncLogic';
import { type AtomicCheckoutResult } from './utils/posLogic';
import { canAccessSection, hasPermission } from './utils/rbac';

import { AccountingView } from './components/AccountingView';
import { AppGlassySidebar } from './components/AppGlassySidebar';
import { AuthView } from './components/AuthView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { DevicesSyncView } from './components/DevicesSyncView';
import { EmployeesRolesView } from './components/EmployeesRolesView';
import { ExpensesView } from './components/ExpensesView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { InventoryView } from './components/InventoryView';
import { LivePreviewWindow } from './components/LivePreviewWindow';
import { ManagerAiWidget } from './components/ManagerAiWidget';
import { NotificationsView } from './components/NotificationsView';
import { PosView } from './components/PosView';
import { ProductsView } from './components/ProductsView';
import { ReportsView } from './components/ReportsView';
import { SalesView } from './components/SalesView';
import { SettingsView } from './components/SettingsView';
import { SetupWizard } from './components/SetupWizard';
import { StoresBranchesView } from './components/StoresBranchesView';
import { SuppliersPurchasesView } from './components/SuppliersPurchasesView';

interface OrgBundleState {
  organization: Organization | null;
  currentMember: OrganizationMember | null;
  stores: Store[];
  branches: Branch[];
  warehouses: Warehouse[];
  roles: RoleDefinition[];
  employees: EmployeeProfile[];
  devices: DeviceRecord[];
  categories: Category[];
  products: Product[];
  variants: ProductVariant[];
  barcodes: BarcodeRecord[];
  stockLevels: StockLevel[];
  stockMovements: StockMovement[];
  stockCounts: StockCount[];
  stockTransfers: StockTransfer[];
  suppliers: Supplier[];
  customers: Customer[];
  purchases: Purchase[];
  sales: Sale[];
  returns: ReturnRecord[];
  payments: PaymentRecord[];
  paymentMethods: PaymentMethodConfig[];
  expenses: ExpenseRecord[];
  accounts: FinancialAccount[];
  currencies: CurrencyConfig[];
  cashSessions: CashSession[];
  notifications: NotificationItem[];
  auditLogs: AuditLogRecord[];
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [orgLinks, setOrgLinks] = useState<OrgLink[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [bundle, setBundle] = useState<OrgBundleState | null>(null);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [deviceId, setDeviceId] = useState('dev_web_default');

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [lang, setLang] = useState<AppLang>('ar');
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [activeCashier, setActiveCashier] = useState<EmployeeProfile | null>(null);

  const [showNewOrgWizard, setShowNewOrgWizard] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [livePreviewDesignOverride, setLivePreviewDesignOverride] = useState<DesignConfig | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  // Sync HTML dir/lang & dark mode class
  useEffect(() => {
    const html = document.documentElement;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    html.lang = lang;

    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
    html.classList.toggle('dark', isDark);
  }, [theme, lang]);

  // Apply custom DesignConfig CSS tokens
  useEffect(() => {
    const cfg = livePreviewDesignOverride ?? bundle?.organization?.designConfig ?? DEFAULT_DESIGN_CONFIG;
    const root = document.documentElement;
    root.style.setProperty('--mgr-primary', cfg.primaryColor);
    root.style.setProperty('--mgr-accent', cfg.accentColor);
    root.style.setProperty('--mgr-glass-blur', `${cfg.glassBlurPx}px`);
    root.style.setProperty('--mgr-radius', `${cfg.cornerRadiusPx}px`);
  }, [bundle?.organization?.designConfig, livePreviewDesignOverride]);

  // Global keyboard shortcut Ctrl+K / Cmd+K for Search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchModal((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Init Device ID & Test Firestore Connection
  useEffect(() => {
    void getOrCreateLocalDeviceId().then(setDeviceId);
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (!user) {
        setUserProfile(null);
        setOrgLinks([]);
        setActiveOrgId('');
        setBundle(null);
      }
    });
    return () => unsub();
  }, []);

  const loadOrganization = useCallback(
    async (orgId: string, uid: string) => {
      setLoadingWorkspace(true);
      setWorkspaceError('');
      try {
        const q = await getOfflineSyncQueue(orgId);
        setSyncQueue(q);

        if (isOnline) {
          const fresh = (await fetchOrganizationBundle(orgId, uid)) as OrgBundleState;
          setBundle(fresh);
          await saveOrgCacheSnapshot(orgId, fresh);
        } else {
          const cached = await loadOrgCacheSnapshot<OrgBundleState>(orgId);
          if (cached) {
            setBundle(cached.snapshot);
          } else {
            setWorkspaceError('أنت غير متصل بالإنترنت ولا توجد نسخة محفوظة مسبقاً لهذه المنشأة.');
          }
        }
      } catch (err) {
        const cached = await loadOrgCacheSnapshot<OrgBundleState>(orgId);
        if (cached) {
          setBundle(cached.snapshot);
        } else {
          setWorkspaceError(err instanceof Error ? err.message : 'تعذر تحميل بيانات المنشأة.');
        }
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [isOnline],
  );

  const bootstrapUser = useCallback(async () => {
    if (!currentUser || !currentUser.emailVerified) return;
    setLoadingWorkspace(true);
    setWorkspaceError('');
    try {
      const profile = await ensureUserProfile({
        uid: currentUser.uid,
        email: currentUser.email || '',
        displayName: currentUser.displayName || currentUser.email?.split('@')[0] || 'المدير',
      });
      setUserProfile(profile);
      setTheme(profile.preferredTheme || 'dark');
      setLang(profile.preferredLang || 'ar');

      const links = await listUserOrganizations(currentUser.uid);
      setOrgLinks(links);
      if (links.length > 0) {
        const chosenId =
          (profile.defaultOrgId && links.some((l) => l.orgId === profile.defaultOrgId)
            ? profile.defaultOrgId
            : links[0].orgId);
        setActiveOrgId(chosenId);
        await loadOrganization(chosenId, currentUser.uid);
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل حسابك.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [currentUser, loadOrganization]);

  useEffect(() => {
    if (authReady && currentUser && currentUser.emailVerified) {
      void bootstrapUser();
    }
  }, [authReady, currentUser, bootstrapUser]);

  const reloadCurrentOrg = useCallback(async () => {
    if (!activeOrgId || !currentUser) return;
    await loadOrganization(activeOrgId, currentUser.uid);
  }, [activeOrgId, currentUser, loadOrganization]);

  const handleChangeTheme = async (next: ThemeMode) => {
    setTheme(next);
    if (currentUser && currentUser.emailVerified) {
      try {
        await updateUserPreferences(currentUser.uid, { preferredTheme: next });
      } catch {
        // Local state already updated
      }
    }
  };

  const handleChangeLang = async (next: AppLang) => {
    setLang(next);
    if (currentUser && currentUser.emailVerified) {
      try {
        await updateUserPreferences(currentUser.uid, { preferredLang: next });
      } catch {
        // Local state already updated
      }
    }
  };

  const handleSyncQueue = useCallback(
    async (forceConflictItem?: SyncQueueItem) => {
      if (!activeOrgId || !currentUser || !isOnline || !bundle) return;
      const queue = forceConflictItem ? [forceConflictItem] : await getOfflineSyncQueue(activeOrgId);
      if (queue.length === 0) return;

      const serverKeys = new Set(bundle.sales.map((s) => s.idempotencyKey));
      const serverLevels = new Map(bundle.stockLevels.map((l) => [l.id, l]));
      const allowNeg = Boolean(forceConflictItem) || hasPermission(bundle.currentMember, 'pos.negative_stock');

      for (const item of queue) {
        if (item.operationType !== 'sale') continue;
        const payload = item.payload as AtomicCheckoutResult;
        const conflict = detectOfflineSaleConflict({
          offlineSale: payload.sale,
          serverIdempotencyKeys: serverKeys,
          serverStockLevels: serverLevels,
          allowNegativeStock: allowNeg,
        });

        if (conflict.status === 'duplicate_already_synced') {
          await removeSyncQueueItem(item.id);
          continue;
        }
        if (conflict.status === 'stock_conflict' && !forceConflictItem) {
          await putSyncQueueItem({
            ...item,
            status: 'conflict',
            conflictReason: conflict.reasonAr,
            updatedAtIso: new Date().toISOString(),
          });
          continue;
        }

        try {
          const syncedSale: Sale = { ...payload.sale, syncStatus: 'synced' };
          const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [
            { subcollection: 'sales', id: syncedSale.id, data: syncedSale as unknown as Record<string, unknown>, isNew: true },
            ...payload.updatedLevels.map((lvl) => ({
              subcollection: 'stock_levels',
              id: lvl.id,
              data: lvl as unknown as Record<string, unknown>,
              isNew: !serverLevels.has(lvl.id),
            })),
            ...payload.movements.map((mov) => ({
              subcollection: 'stock_movements',
              id: mov.id,
              data: mov as unknown as Record<string, unknown>,
              isNew: true,
            })),
            ...payload.paymentRecords.map((pr) => ({
              subcollection: 'payments',
              id: pr.id,
              data: pr as unknown as Record<string, unknown>,
              isNew: true,
            })),
          ];
          if (payload.updatedCustomer) {
            ops.push({
              subcollection: 'customers',
              id: payload.updatedCustomer.id,
              data: payload.updatedCustomer as unknown as Record<string, unknown>,
              isNew: false,
            });
          }
          if (payload.updatedCashSession) {
            ops.push({
              subcollection: 'cash_sessions',
              id: payload.updatedCashSession.id,
              data: payload.updatedCashSession as unknown as Record<string, unknown>,
              isNew: false,
            });
          }
          await commitAtomicBatchWrites(activeOrgId, ops);
          await removeSyncQueueItem(item.id);
          serverKeys.add(syncedSale.idempotencyKey);
        } catch (err) {
          await putSyncQueueItem(
            markSyncItemRetry(item, err instanceof Error ? err.message : 'فشلت المزامنة المؤقتة'),
          );
        }
      }

      await loadOrganization(activeOrgId, currentUser.uid);
    },
    [activeOrgId, currentUser, isOnline, bundle, loadOrganization],
  );

  // Automatic sync when coming back online
  useEffect(() => {
    if (isOnline && syncQueue.some((q) => q.status === 'pending')) {
      void handleSyncQueue();
    }
  }, [isOnline, syncQueue, handleSyncQueue]);

  // Effective member (combines org membership + active cashier PIN session if switched)
  const effectiveMember = useMemo<OrganizationMember | null>(() => {
    if (!bundle?.currentMember) return null;
    if (!activeCashier) return bundle.currentMember;
    return {
      ...bundle.currentMember,
      displayName: activeCashier.name,
      roleKey: activeCashier.roleKey,
      permissions: activeCashier.permissions,
      storeIds: activeCashier.storeIds,
      branchIds: activeCashier.branchIds,
      isActive: activeCashier.isActive,
    };
  }, [bundle?.currentMember, activeCashier]);

  const unreadNotificationsCount = useMemo(() => {
    if (!bundle) return 0;
    const savedUnread = bundle.notifications.filter((n) => !n.isRead).length;
    const conflictCount = syncQueue.filter((q) => q.status === 'conflict' || q.status === 'failed').length;
    return savedUnread + conflictCount;
  }, [bundle, syncQueue]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#101B35]">
        <div className="glass-panel rounded-2xl px-6 py-4 text-sm font-medium">
          جارٍ تهيئة منصة MANAGER...
        </div>
      </div>
    );
  }

  // Gate 1: Auth & Email Verification
  if (!currentUser || !currentUser.emailVerified) {
    return (
      <AuthView
        currentUser={currentUser}
        theme={theme}
        lang={lang}
        onChangeTheme={handleChangeTheme}
        onChangeLang={handleChangeLang}
        onRefreshVerification={async () => {
          if (auth.currentUser) {
            await auth.currentUser.reload();
            setCurrentUser({ ...auth.currentUser } as User);
            if (auth.currentUser.emailVerified) {
              await bootstrapUser();
            }
          }
        }}
        onSignOut={logOut}
      />
    );
  }

  // Gate 2: Initial 10-Step Setup Wizard if user has no org or requested new org
  if (showNewOrgWizard || (!loadingWorkspace && orgLinks.length === 0)) {
    return (
      <SetupWizard
        uid={currentUser.uid}
        email={currentUser.email || ''}
        displayName={userProfile?.displayName || currentUser.displayName || 'المدير'}
        deviceId={deviceId}
        onCompleted={async (newOrgId) => {
          setShowNewOrgWizard(false);
          await updateUserPreferences(currentUser.uid, { defaultOrgId: newOrgId });
          const links = await listUserOrganizations(currentUser.uid);
          setOrgLinks(links);
          setActiveOrgId(newOrgId);
          await loadOrganization(newOrgId, currentUser.uid);
          setActiveSection('dashboard');
        }}
        onCancel={orgLinks.length > 0 ? () => setShowNewOrgWizard(false) : undefined}
      />
    );
  }

  if (loadingWorkspace && !bundle) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#101B35]">
        <div className="glass-panel rounded-2xl px-6 py-4 text-sm font-medium">
          جارٍ تحميل بيانات المنشأة الفعلية...
        </div>
      </div>
    );
  }

  if (workspaceError && !bundle) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#101B35] p-6">
        <div className="glass-panel max-w-md w-full rounded-2xl p-6 space-y-4 text-center">
          <p className="text-sm text-red-500 font-semibold">{workspaceError}</p>
          <button
            type="button"
            onClick={bootstrapUser}
            className="px-4 py-2 rounded-xl bg-[#5B8DEF] text-white text-xs font-semibold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!bundle || !bundle.organization || !effectiveMember) {
    return null;
  }

  const org = bundle.organization;
  const actorName = effectiveMember.displayName || userProfile?.displayName || 'المستخدم';
  const designCfg = livePreviewDesignOverride ?? org.designConfig ?? DEFAULT_DESIGN_CONFIG;

  const ensureSectionAllowed = (sec: NavSectionId): NavSectionId => {
    if (canAccessSection(effectiveMember, sec)) return sec;
    if (canAccessSection(effectiveMember, 'pos')) return 'pos';
    return 'dashboard';
  };
  const currentSec = ensureSectionAllowed(activeSection);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#101B35] text-slate-900 dark:text-white flex flex-col md:flex-row">
      <AppGlassySidebar
        activeSection={currentSec}
        onSelectSection={(sec) => setActiveSection(sec)}
        lang={lang}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        onChangeLang={handleChangeLang}
        userName={actorName}
        userEmail={currentUser.email || ''}
        member={effectiveMember}
        orgLinks={orgLinks}
        activeOrg={org}
        stores={bundle.stores}
        branches={bundle.branches}
        selectedStoreId={selectedStoreId}
        selectedBranchId={selectedBranchId}
        onSelectOrg={async (nextOrgId) => {
          setActiveOrgId(nextOrgId);
          setSelectedStoreId('');
          setSelectedBranchId('');
          await updateUserPreferences(currentUser.uid, { defaultOrgId: nextOrgId });
          await loadOrganization(nextOrgId, currentUser.uid);
        }}
        onSelectStore={(sid) => {
          setSelectedStoreId(sid);
          setSelectedBranchId('');
        }}
        onSelectBranch={(bid) => setSelectedBranchId(bid)}
        onOpenNewOrgWizard={() => setShowNewOrgWizard(true)}
        unreadNotificationsCount={unreadNotificationsCount}
        onLogout={logOut}
        sidebarStyle={designCfg.sidebarStyle}
      />

      <main className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-8 space-y-5">
        {/* Top Workspace Bar: Search + Live Preview Window + Offline Sync Status */}
        <header className="glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <button
              type="button"
              onClick={() => setShowSearchModal(true)}
              className="w-full max-w-md flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white/70 dark:bg-[#101B35]/50 text-xs text-slate-500 dark:text-[#C5CBD6] hover:border-[#5B8DEF] transition"
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[#5B8DEF]" />
                بحث شامل في المنتجات، الفواتير، العملاء...
              </span>
              <span className="font-mono-tabular text-[10px] opacity-70">Ctrl+K</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isOnline && (
              <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-500 text-xs font-semibold flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                وضع عدم الاتصال (حفظ محلي)
              </span>
            )}
            {syncQueue.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncQueue()}
                className="px-3 py-1.5 rounded-xl bg-[#5B8DEF]/15 text-[#5B8DEF] text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                مزامنة ({syncQueue.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLivePreview(true)}
              className="px-3 py-1.5 rounded-xl border border-[#5B8DEF]/40 text-[#5B8DEF] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#5B8DEF]/10 transition"
            >
              <Eye className="w-3.5 h-3.5" />
              المعاينة المباشرة للتصميم
            </button>
          </div>
        </header>

        {/* Active Section */}
        {currentSec === 'dashboard' && (
          <DashboardView
            org={org}
            lang={lang}
            stores={bundle.stores}
            branches={bundle.branches}
            products={bundle.products}
            variants={bundle.variants}
            stockLevels={bundle.stockLevels}
            sales={bundle.sales}
            returns={bundle.returns}
            expenses={bundle.expenses}
            customers={bundle.customers}
            suppliers={bundle.suppliers}
            cashSessions={bundle.cashSessions}
            notifications={bundle.notifications}
            currencies={bundle.currencies}
            syncQueue={syncQueue}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            isOnline={isOnline}
            onNavigate={setActiveSection}
            onSyncNow={() => handleSyncQueue()}
          />
        )}

        {currentSec === 'stores' && (
          <StoresBranchesView
            org={org}
            uid={currentUser.uid}
            stores={bundle.stores}
            branches={bundle.branches}
            warehouses={bundle.warehouses}
            onReload={reloadCurrentOrg}
            onOpenNewOrgWizard={() => setShowNewOrgWizard(true)}
          />
        )}

        {currentSec === 'products' && (
          <ProductsView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            stores={bundle.stores}
            categories={bundle.categories}
            suppliers={bundle.suppliers}
            products={bundle.products}
            variants={bundle.variants}
            stockLevels={bundle.stockLevels}
            stockMovements={bundle.stockMovements}
            selectedStoreId={selectedStoreId}
            canManage={hasPermission(effectiveMember, 'products.manage')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'inventory' && (
          <InventoryView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            stores={bundle.stores}
            branches={bundle.branches}
            warehouses={bundle.warehouses}
            products={bundle.products}
            variants={bundle.variants}
            stockLevels={bundle.stockLevels}
            stockMovements={bundle.stockMovements}
            stockCounts={bundle.stockCounts}
            stockTransfers={bundle.stockTransfers}
            sales={bundle.sales}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            canManage={hasPermission(effectiveMember, 'inventory.manage')}
            allowNegativeStock={hasPermission(effectiveMember, 'pos.negative_stock')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'pos' && (
          <PosView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            activeCashier={activeCashier}
            lang={lang}
            deviceId={deviceId}
            isOnline={isOnline}
            stores={bundle.stores}
            branches={bundle.branches}
            warehouses={bundle.warehouses}
            categories={bundle.categories}
            products={bundle.products}
            variants={bundle.variants}
            stockLevels={bundle.stockLevels}
            customers={bundle.customers}
            sales={bundle.sales}
            currencies={bundle.currencies}
            paymentMethods={bundle.paymentMethods}
            accounts={bundle.accounts}
            cashSessions={bundle.cashSessions}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            allowNegativeStock={hasPermission(effectiveMember, 'pos.negative_stock')}
            canQuickAddProduct={hasPermission(effectiveMember, 'products.manage')}
            onOfflineSaleRecorded={async (offlineRes) => {
              setBundle((prev) => {
                if (!prev) return prev;
                const levelMap = new Map(prev.stockLevels.map((l) => [l.id, l]));
                for (const nl of offlineRes.updatedLevels) levelMap.set(nl.id, nl);
                return {
                  ...prev,
                  sales: [offlineRes.sale, ...prev.sales],
                  stockLevels: [...levelMap.values()],
                  customers: offlineRes.updatedCustomer
                    ? prev.customers.map((c) =>
                        c.id === offlineRes.updatedCustomer!.id ? offlineRes.updatedCustomer! : c,
                      )
                    : prev.customers,
                  cashSessions: offlineRes.updatedCashSession
                    ? prev.cashSessions.map((cs) =>
                        cs.id === offlineRes.updatedCashSession!.id ? offlineRes.updatedCashSession! : cs,
                      )
                    : prev.cashSessions,
                };
              });
              const q = await getOfflineSyncQueue(org.id);
              setSyncQueue(q);
            }}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'sales' && (
          <SalesView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            sales={bundle.sales}
            returns={bundle.returns}
            customers={bundle.customers}
            stockLevels={bundle.stockLevels}
            cashSessions={bundle.cashSessions}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            canReturn={hasPermission(effectiveMember, 'pos.return')}
            onReload={reloadCurrentOrg}
          />
        )}

        {(currentSec === 'suppliers' || currentSec === 'purchases') && (
          <SuppliersPurchasesView
            mode={currentSec}
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            stores={bundle.stores}
            branches={bundle.branches}
            warehouses={bundle.warehouses}
            suppliers={bundle.suppliers}
            purchases={bundle.purchases}
            products={bundle.products}
            stockLevels={bundle.stockLevels}
            accounts={bundle.accounts}
            currencies={bundle.currencies}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            canManageSuppliers={hasPermission(effectiveMember, 'suppliers.manage')}
            canManagePurchases={hasPermission(effectiveMember, 'purchases.manage')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'customers' && (
          <CustomersView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            stores={bundle.stores}
            branches={bundle.branches}
            customers={bundle.customers}
            sales={bundle.sales}
            payments={bundle.payments}
            accounts={bundle.accounts}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            canManage={hasPermission(effectiveMember, 'customers.manage')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'expenses' && (
          <ExpensesView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            stores={bundle.stores}
            branches={bundle.branches}
            expenses={bundle.expenses}
            accounts={bundle.accounts}
            currencies={bundle.currencies}
            cashSessions={bundle.cashSessions}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
            canManage={hasPermission(effectiveMember, 'expenses.manage')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'accounting' && (
          <AccountingView
            org={org}
            uid={currentUser.uid}
            lang={lang}
            sales={bundle.sales}
            returns={bundle.returns}
            payments={bundle.payments}
            expenses={bundle.expenses}
            purchases={bundle.purchases}
            customers={bundle.customers}
            suppliers={bundle.suppliers}
            accounts={bundle.accounts}
            currencies={bundle.currencies}
            canManageAccounting={hasPermission(effectiveMember, 'accounting.manage')}
            canManageCurrencies={hasPermission(effectiveMember, 'currencies.manage')}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'employees' && (
          <EmployeesRolesView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            employees={bundle.employees}
            roles={bundle.roles}
            stores={bundle.stores}
            branches={bundle.branches}
            auditLogs={bundle.auditLogs}
            activeCashier={activeCashier}
            onSwitchCashierSession={setActiveCashier}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'devices' && (
          <DevicesSyncView
            org={org}
            uid={currentUser.uid}
            actorName={actorName}
            lang={lang}
            currentDeviceId={deviceId}
            isOnline={isOnline}
            stores={bundle.stores}
            branches={bundle.branches}
            devices={bundle.devices}
            syncQueue={syncQueue}
            onSyncNow={() => handleSyncQueue()}
            onResolveConflictForce={(item) => handleSyncQueue(item)}
            onDiscardSyncItem={async (itemId) => {
              await removeSyncQueueItem(itemId);
              setSyncQueue(await getOfflineSyncQueue(org.id));
            }}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'reports' && (
          <ReportsView
            org={org}
            lang={lang}
            branches={bundle.branches}
            products={bundle.products}
            stockLevels={bundle.stockLevels}
            stockMovements={bundle.stockMovements}
            sales={bundle.sales}
            returns={bundle.returns}
            purchases={bundle.purchases}
            expenses={bundle.expenses}
            payments={bundle.payments}
            customers={bundle.customers}
            suppliers={bundle.suppliers}
            cashSessions={bundle.cashSessions}
            selectedStoreId={selectedStoreId}
            selectedBranchId={selectedBranchId}
          />
        )}

        {currentSec === 'notifications' && (
          <NotificationsView
            org={org}
            notifications={bundle.notifications}
            products={bundle.products}
            stockLevels={bundle.stockLevels}
            cashSessions={bundle.cashSessions}
            devices={bundle.devices}
            syncQueue={syncQueue}
            onNavigate={setActiveSection}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'settings' && userProfile && (
          <SettingsView
            org={org}
            userProfile={userProfile}
            uid={currentUser.uid}
            lang={lang}
            theme={theme}
            paymentMethods={bundle.paymentMethods}
            fullBundleForBackup={bundle as unknown as Record<string, unknown>}
            canManageSettings={hasPermission(effectiveMember, 'settings.manage')}
            onChangeTheme={handleChangeTheme}
            onChangeLang={handleChangeLang}
            onOpenLivePreview={() => setShowLivePreview(true)}
            onNavigate={setActiveSection}
            onReload={reloadCurrentOrg}
          />
        )}
      </main>

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        org={org}
        member={effectiveMember}
        products={bundle.products}
        sales={bundle.sales}
        customers={bundle.customers}
        suppliers={bundle.suppliers}
        employees={bundle.employees}
        stores={bundle.stores}
        branches={bundle.branches}
        onNavigate={setActiveSection}
      />

      {/* Live Preview & Visual Element Editor */}
      <LivePreviewWindow
        isOpen={showLivePreview}
        onClose={() => {
          setShowLivePreview(false);
          setLivePreviewDesignOverride(null);
        }}
        org={org}
        theme={theme}
        lang={lang}
        onChangeTheme={handleChangeTheme}
        onChangeLang={handleChangeLang}
        onPreviewDesignChange={setLivePreviewDesignOverride}
        onReload={reloadCurrentOrg}
      />

      {/* Permanent Floating AI Assistant */}
      <ManagerAiWidget
        org={org}
        member={effectiveMember}
        isOnline={isOnline}
        products={bundle.products}
        stockLevels={bundle.stockLevels}
        sales={bundle.sales}
        returns={bundle.returns}
        expenses={bundle.expenses}
        purchases={bundle.purchases}
        customers={bundle.customers}
        suppliers={bundle.suppliers}
        onNavigate={setActiveSection}
      />
    </div>
  );
}
