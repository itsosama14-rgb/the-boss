import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  getCurrentSupabaseUser,
  getStoredEmployeeSession,
  isAuthChallengeInProgress,
  logOut,
  setStoredEmployeeSession,
  supabase,
  testSupabaseConnection,
} from './lib/supabase';
import {
  commitAtomicBatchWrites,
  DEFAULT_DESIGN_CONFIG,
  ensureUserProfile,
  fetchOrganizationBundle,
  listUserOrganizations,
  updateUserPreferences,
} from './services/supabaseService';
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
  ScopedEmployeeSession,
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

interface AppUserIdentity {
  uid: string;
  email: string;
  displayName?: string;
}
import { detectOfflineSaleConflict, markSyncItemRetry } from './utils/offlineSyncLogic';
import { type AtomicCheckoutResult } from './utils/posLogic';
import { canAccessSection, hasPermission } from './utils/rbac';
import { requestAppStartupPermissions } from './utils/appPermissions';
import { PageTransition, WorkspaceSkeleton } from './components/MotionPrimitives';

import { AccountingView } from './components/AccountingView';
import { AppGlassySidebar } from './components/AppGlassySidebar';
import { AuthView } from './components/AuthView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { DevicesSyncView } from './components/DevicesSyncView';
import { EmployeesRolesView } from './components/EmployeesRolesView';
import { ExpensesView } from './components/ExpensesView';
import { GlassyPinModal } from './components/GlassyPinModal';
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
  const [currentUser, setCurrentUser] = useState<AppUserIdentity | null>(null);
  const [employeeSession, setEmployeeSession] = useState<ScopedEmployeeSession | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [orgLinks, setOrgLinks] = useState<OrgLink[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [bundle, setBundle] = useState<OrgBundleState | null>(null);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [deviceId, setDeviceId] = useState('dev_web_default');

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [lang, setLang] = useState<AppLang>('ar');
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [prevSection, setPrevSection] = useState<NavSectionId>('dashboard');
  const visitedSectionsRef = useRef<Set<NavSectionId>>(new Set());
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [activeCashier, setActiveCashier] = useState<EmployeeProfile | null>(null);

  const effectiveActorUid = currentUser?.uid || employeeSession?.employee.id || '';
  const effectiveActorEmail = currentUser?.email || employeeSession?.employee.email || '';

  // Reset per-workspace section pop-in tracking when switching organization or user
  useEffect(() => {
    visitedSectionsRef.current.clear();
  }, [activeOrgId, effectiveActorUid]);

  const handleNavigateSection = useCallback(
    (nextSection: NavSectionId) => {
      if (nextSection !== activeSection) {
        visitedSectionsRef.current.add(activeSection);
        setPrevSection(activeSection);
        setActiveSection(nextSection);
      }
    },
    [activeSection],
  );

  const [showNewOrgWizard, setShowNewOrgWizard] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [livePreviewDesignOverride, setLivePreviewDesignOverride] = useState<DesignConfig | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [pendingPosCameraOpen, setPendingPosCameraOpen] = useState(false);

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

  // Init Device ID, Permissions & Test Supabase Connection
  useEffect(() => {
    void getOrCreateLocalDeviceId().then(setDeviceId);
    void testSupabaseConnection();
    void requestAppStartupPermissions();
  }, []);

  // Support Android Widget / Launcher Shortcut / PWA Shortcut launching directly into POS Camera
  useEffect(() => {
    const inspectLaunchUrl = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const sec = params.get('section');
      const scanner = params.get('scanner');
      const hash = window.location.hash.toLowerCase();

      if (sec === 'pos' || hash === '#pos' || hash === '#pos-camera') {
        setActiveSection('pos');
        if (scanner === 'camera' || hash === '#pos-camera') {
          setPendingPosCameraOpen(true);
        }
        try {
          const cleanUrl = `${window.location.pathname}${window.location.hash === '#pos-camera' ? '' : window.location.hash}`;
          window.history.replaceState({}, '', cleanUrl);
        } catch {
          // Ignore history replacement failures
        }
      }
    };

    const onOpenPosCamera = () => {
      setActiveSection('pos');
      setPendingPosCameraOpen(true);
    };

    inspectLaunchUrl();
    window.addEventListener('manager:open-pos-camera', onOpenPosCamera);
    window.addEventListener('hashchange', inspectLaunchUrl);
    return () => {
      window.removeEventListener('manager:open-pos-camera', onOpenPosCamera);
      window.removeEventListener('hashchange', inspectLaunchUrl);
    };
  }, []);

  // Auth listener (Owner via Supabase Auth OR Scoped Employee Session)
  useEffect(() => {
    let mounted = true;
    const initAuth = async () => {
      const storedEmp = getStoredEmployeeSession();
      if (storedEmp) {
        if (!mounted) return;
        setEmployeeSession(storedEmp);
        setCurrentUser(null);
        setActiveOrgId(storedEmp.orgId);
        setAuthReady(true);
        return;
      }

      const user = await getCurrentSupabaseUser();
      if (!mounted) return;
      if (user) {
        setCurrentUser({
          uid: user.id,
          email: user.email || '',
          displayName:
            (user.user_metadata?.display_name as string | undefined) ||
            (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined) ||
            user.email?.split('@')[0] ||
            'المدير',
        });
      } else {
        setCurrentUser(null);
      }
      setAuthReady(true);
    };

    void initAuth();

    const subscription = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (getStoredEmployeeSession()) return;
      if (isAuthChallengeInProgress()) return;
      const u = session?.user;
      if (u) {
        setCurrentUser({
          uid: u.id,
          email: u.email || '',
          displayName:
            (u.user_metadata?.display_name as string | undefined) ||
            (u.user_metadata?.full_name as string | undefined) ||
            (u.user_metadata?.name as string | undefined) ||
            u.email?.split('@')[0] ||
            'المدير',
        });
      } else {
        setCurrentUser(null);
        setUserProfile(null);
        setOrgLinks([]);
        setActiveOrgId('');
        setBundle(null);
        setActiveCashier(null);
      }
    });

    return () => {
      mounted = false;
      subscription?.data.subscription.unsubscribe();
    };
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
        const errMsg = err instanceof Error ? err.message : 'تعذر تحميل بيانات المنشأة.';
        if (errMsg.includes('انتهت صلاحية الجلسة') || errMsg.includes('غير صالحة')) {
          setStoredEmployeeSession(null);
          setEmployeeSession(null);
        }
        const cached = await loadOrgCacheSnapshot<OrgBundleState>(orgId);
        if (cached) {
          setBundle(cached.snapshot);
        } else {
          setWorkspaceError(errMsg);
        }
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [isOnline],
  );

  const bootstrapUser = useCallback(async () => {
    if (employeeSession) {
      setLoadingWorkspace(true);
      setWorkspaceError('');
      try {
        setUserProfile({
          uid: employeeSession.employee.id,
          email: employeeSession.employee.email,
          displayName: employeeSession.employee.name,
          preferredTheme: theme,
          preferredLang: lang,
          defaultOrgId: employeeSession.orgId,
          mfaEnabled: true,
        });
        setOrgLinks([
          {
            orgId: employeeSession.orgId,
            orgName: employeeSession.orgName || 'المتجر',
            roleKey: employeeSession.employee.roleKey,
          },
        ]);
        setActiveOrgId(employeeSession.orgId);
        await loadOrganization(employeeSession.orgId, employeeSession.employee.id);
      } catch (err) {
        setWorkspaceError(err instanceof Error ? err.message : 'تعذر تحميل مساحة عمل الموظف.');
      } finally {
        setLoadingWorkspace(false);
      }
      return;
    }

    if (!currentUser) return;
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
          profile.defaultOrgId && links.some((l) => l.orgId === profile.defaultOrgId)
            ? profile.defaultOrgId
            : links[0].orgId;
        setActiveOrgId(chosenId);
        await loadOrganization(chosenId, currentUser.uid);
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل حسابك.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [currentUser, employeeSession, lang, loadOrganization, theme]);

  useEffect(() => {
    if (authReady && (currentUser || employeeSession)) {
      void bootstrapUser();
    }
  }, [authReady, currentUser, employeeSession, bootstrapUser]);

  const reloadCurrentOrg = useCallback(async () => {
    if (!activeOrgId || !effectiveActorUid) return;
    await loadOrganization(activeOrgId, effectiveActorUid);
  }, [activeOrgId, effectiveActorUid, loadOrganization]);

  // Realtime notification updates for Owner (e.g., incoming Employee 6-digit login code)
  useEffect(() => {
    if (!supabase || !activeOrgId || !isOnline || !currentUser || employeeSession) return;
    const channel = supabase
      .channel(`org_notifications_${activeOrgId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'organizations',
          filter: `id=eq.${activeOrgId}`,
        },
        () => {
          void reloadCurrentOrg();
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [activeOrgId, currentUser, employeeSession, isOnline, reloadCurrentOrg]);

  const handleChangeTheme = async (next: ThemeMode) => {
    setTheme(next);
    if (currentUser && !employeeSession) {
      try {
        await updateUserPreferences(currentUser.uid, { preferredTheme: next });
      } catch {
        // Local state already updated
      }
    }
  };

  const handleChangeLang = async (next: AppLang) => {
    setLang(next);
    if (currentUser && !employeeSession) {
      try {
        await updateUserPreferences(currentUser.uid, { preferredLang: next });
      } catch {
        // Local state already updated
      }
    }
  };

  const handleLogoutAll = useCallback(async () => {
    await logOut();
    setEmployeeSession(null);
    setCurrentUser(null);
    setUserProfile(null);
    setOrgLinks([]);
    setActiveOrgId('');
    setBundle(null);
    setActiveCashier(null);
  }, []);

  const handleSyncQueue = useCallback(
    async (forceConflictItem?: SyncQueueItem) => {
      if (!activeOrgId || !effectiveActorUid || !isOnline || !bundle) return;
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

      await loadOrganization(activeOrgId, effectiveActorUid);
    },
    [activeOrgId, effectiveActorUid, isOnline, bundle, loadOrganization],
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
      <MotionConfig reducedMotion="user">
        <WorkspaceSkeleton label="جارٍ تهيئة منصة MANAGER..." />
      </MotionConfig>
    );
  }

  // Gate 1: Splash + Dual Auth (Owner 6-digit Email OTP / Employee Employment Code + Owner Approval Code)
  if (!currentUser && !employeeSession) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthView
          theme={theme}
          lang={lang}
          deviceId={deviceId}
          onChangeTheme={handleChangeTheme}
          onChangeLang={handleChangeLang}
          onOwnerAuthenticated={async () => {
            setStoredEmployeeSession(null);
            setEmployeeSession(null);
            const user = await getCurrentSupabaseUser();
            if (user) {
              setCurrentUser({
                uid: user.id,
                email: user.email || '',
                displayName:
                  (user.user_metadata?.display_name as string | undefined) ||
                  (user.user_metadata?.full_name as string | undefined) ||
                  (user.user_metadata?.name as string | undefined) ||
                  user.email?.split('@')[0] ||
                  'المدير',
              });
            }
          }}
          onEmployeeAuthenticated={async (empSession) => {
            setCurrentUser(null);
            setEmployeeSession(empSession);
            setActiveOrgId(empSession.orgId);
          }}
        />
      </MotionConfig>
    );
  }

  // Gate 2: Initial Setup Wizard (Owner only) if user genuinely has no org and no bootstrap error
  if (!employeeSession && currentUser && (showNewOrgWizard || (!loadingWorkspace && !workspaceError && orgLinks.length === 0))) {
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
      <MotionConfig reducedMotion="user">
        <WorkspaceSkeleton label="جارٍ تحميل بيانات المنشأة الفعلية..." />
      </MotionConfig>
    );
  }

  if (workspaceError && !bundle) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3FAF7] dark:bg-[#0B1D17] p-6">
        <div className="glass-panel max-w-md w-full rounded-2xl p-6 space-y-4 text-center">
          <p className="text-sm text-red-500 font-semibold">{workspaceError}</p>
          <button
            type="button"
            onClick={bootstrapUser}
            className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold hover:brightness-110 transition"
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
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen ambient-workspace-bg text-slate-900 dark:text-white flex flex-col md:flex-row">
      <AppGlassySidebar
        activeSection={currentSec}
        onSelectSection={handleNavigateSection}
        lang={lang}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        onChangeLang={handleChangeLang}
        userName={actorName}
        userEmail={effectiveActorEmail}
        member={effectiveMember}
        orgLinks={orgLinks}
        activeOrg={org}
        stores={bundle.stores}
        branches={bundle.branches}
        selectedStoreId={selectedStoreId}
        selectedBranchId={selectedBranchId}
        onSelectOrg={async (nextOrgId) => {
          if (employeeSession) return;
          setActiveOrgId(nextOrgId);
          setSelectedStoreId('');
          setSelectedBranchId('');
          if (currentUser) {
            await updateUserPreferences(currentUser.uid, { defaultOrgId: nextOrgId });
            await loadOrganization(nextOrgId, currentUser.uid);
          }
        }}
        onSelectStore={(sid) => {
          setSelectedStoreId(sid);
          setSelectedBranchId('');
        }}
        onSelectBranch={(bid) => setSelectedBranchId(bid)}
        onOpenNewOrgWizard={() => {
          if (!employeeSession) setShowNewOrgWizard(true);
        }}
        onOpenGlobalSearch={() => setShowSearchModal(true)}
        unreadNotificationsCount={unreadNotificationsCount}
        isOnline={isOnline}
        onLogout={() => void handleLogoutAll()}
        sidebarStyle={designCfg.sidebarStyle}
      />

      <main className="flex-1 min-w-0 overflow-x-clip p-4 md:p-6 pb-24 md:pb-8">
        {/* Active Section with instant silky reveal & first-visit pop-in */}
        <PageTransition
          pageKey={currentSec}
          prevPageKey={prevSection}
          lang={lang}
          isFirstVisit={!visitedSectionsRef.current.has(currentSec)}
          className="w-full"
        >
            {currentSec === 'dashboard' && (
          <DashboardView
            org={org}
            actorName={actorName}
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
            onNavigate={handleNavigateSection}
            onSyncNow={() => handleSyncQueue()}
          />
        )}

        {currentSec === 'stores' && (
          <StoresBranchesView
            org={org}
            uid={effectiveActorUid}
            stores={bundle.stores}
            branches={bundle.branches}
            warehouses={bundle.warehouses}
            onReload={reloadCurrentOrg}
            onOpenNewOrgWizard={() => {
              if (!employeeSession) setShowNewOrgWizard(true);
            }}
          />
        )}

        {currentSec === 'products' && (
          <ProductsView
            org={org}
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            autoOpenCamera={pendingPosCameraOpen}
            onAutoCameraConsumed={() => setPendingPosCameraOpen(false)}
            onOpenPinModal={() => setShowPinModal(true)}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
            actorName={actorName}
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
            uid={effectiveActorUid}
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
            uid={effectiveActorUid}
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
            onNavigate={handleNavigateSection}
            onReload={reloadCurrentOrg}
          />
        )}

        {currentSec === 'settings' && userProfile && (
          <SettingsView
            org={org}
            userProfile={userProfile}
            uid={effectiveActorUid}
            lang={lang}
            theme={theme}
            paymentMethods={bundle.paymentMethods}
            fullBundleForBackup={bundle as unknown as Record<string, unknown>}
            canManageSettings={hasPermission(effectiveMember, 'settings.manage')}
            onChangeTheme={handleChangeTheme}
            onChangeLang={handleChangeLang}
            onOpenLivePreview={() => setShowLivePreview(true)}
            onNavigate={handleNavigateSection}
            onReload={reloadCurrentOrg}
          />
        )}
        </PageTransition>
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
        onNavigate={handleNavigateSection}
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

      {/* Glassy Employee PIN Switcher Modal (V15) */}
      <GlassyPinModal
        isOpen={showPinModal}
        onClose={() => setShowPinModal(false)}
        orgId={org.id}
        actorUid={effectiveActorUid}
        actorName={actorName}
        employees={bundle.employees}
        activeCashier={activeCashier}
        onSuccess={(emp) => setActiveCashier(emp)}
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
        onNavigate={handleNavigateSection}
      />
      </div>
    </MotionConfig>
  );
}
