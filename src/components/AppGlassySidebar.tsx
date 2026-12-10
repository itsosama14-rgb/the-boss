import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileSpreadsheet,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  MonitorSmartphone,
  Moon,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppLang,
  Branch,
  NavSectionId,
  Organization,
  OrganizationMember,
  OrgLink,
  Store,
  ThemeMode,
} from '../types/manager';
import { NAV_ITEMS } from '../utils/i18n';
import { canAccessSection } from '../utils/rbac';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ManagerLogo } from './ManagerLogo';

const ICON_MAP: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  dashboard: Home,
  stores: Building2,
  products: Package,
  inventory: Boxes,
  sales: Receipt,
  pos: ShoppingCart,
  purchases: ShoppingBag,
  customers: Users,
  suppliers: Truck,
  accounting: Wallet,
  expenses: CreditCard,
  employees: UserCheck,
  devices: MonitorSmartphone,
  reports: BarChart3,
  notifications: Bell,
  settings: Settings,
};

interface AppGlassySidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  lang: AppLang;
  theme: ThemeMode;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLang: (l: AppLang) => void;
  userName: string;
  userEmail: string;
  member: OrganizationMember;
  orgLinks: OrgLink[];
  activeOrg: Organization;
  stores: Store[];
  branches: Branch[];
  selectedStoreId: string;
  selectedBranchId: string;
  onSelectOrg: (orgId: string) => void;
  onSelectStore: (storeId: string) => void;
  onSelectBranch: (branchId: string) => void;
  onOpenNewOrgWizard: () => void;
  unreadNotificationsCount: number;
  onLogout: () => void;
  sidebarStyle?: 'floating' | 'docked';
}

export const AppGlassySidebar: React.FC<AppGlassySidebarProps> = ({
  activeSection,
  onSelectSection,
  lang,
  theme,
  onChangeTheme,
  onChangeLang,
  userName,
  userEmail,
  member,
  orgLinks,
  activeOrg,
  stores,
  branches,
  selectedStoreId,
  selectedBranchId,
  onSelectOrg,
  onSelectStore,
  onSelectBranch,
  onOpenNewOrgWizard,
  unreadNotificationsCount,
  onLogout,
  sidebarStyle = 'floating',
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => canAccessSection(member, item.id));
  const filteredBranches = selectedStoreId
    ? branches.filter((b) => b.storeId === selectedStoreId)
    : branches;

  const nextTheme = (): ThemeMode => {
    if (theme === 'dark') return 'light';
    if (theme === 'light') return 'system';
    return 'dark';
  };

  const themeLabel =
    theme === 'dark'
      ? lang === 'ar' ? 'داكن' : 'Dark'
      : theme === 'light'
        ? lang === 'ar' ? 'فاتح' : 'Light'
        : lang === 'ar' ? 'تلقائي' : 'System';

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileDrawerOpen(false);
  };

  const SidebarBody = (isMobile = false) => (
    <div className="flex flex-col h-full justify-between gap-3">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <ManagerLogo compact={collapsed && !isMobile} />
          {!isMobile ? (
            <button
              type="button"
              aria-label={collapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
              onClick={() => setCollapsed((c) => !c)}
              className="p-1.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10 transition shrink-0"
            >
              {collapsed ? (
                lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />
              ) : lang === 'ar' ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          ) : (
            <button
              type="button"
              aria-label="إغلاق القائمة"
              onClick={() => setMobileDrawerOpen(false)}
              className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Selectors */}
        {(!collapsed || isMobile) && (
          <div className="space-y-2 pt-1">
            <div>
              <label htmlFor="sidebar-org-select" className="sr-only">
                اختيار المنشأة
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  id="sidebar-org-select"
                  value={activeOrg.id}
                  onChange={(e) => onSelectOrg(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101B35]/70 px-2.5 py-1.5 text-xs font-medium truncate"
                >
                  {orgLinks.map((ol) => (
                    <option key={ol.orgId} value={ol.orgId}>
                      {ol.orgName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onOpenNewOrgWizard}
                  title="إضافة منشأة جديدة"
                  aria-label="إضافة منشأة جديدة"
                  className="px-2 py-1.5 rounded-xl border border-[#5B8DEF]/40 text-[#5B8DEF] text-xs font-bold hover:bg-[#5B8DEF]/15 shrink-0"
                >
                  +
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label htmlFor="sidebar-store-select" className="sr-only">
                  اختيار المتجر
                </label>
                <select
                  id="sidebar-store-select"
                  value={selectedStoreId}
                  onChange={(e) => onSelectStore(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101B35]/70 px-2 py-1.5 text-xs truncate"
                >
                  <option value="">{lang === 'ar' ? 'كل المتاجر' : 'All Stores'}</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sidebar-branch-select" className="sr-only">
                  اختيار الفرع
                </label>
                <select
                  id="sidebar-branch-select"
                  value={selectedBranchId}
                  onChange={(e) => onSelectBranch(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101B35]/70 px-2 py-1.5 text-xs truncate"
                >
                  <option value="">{lang === 'ar' ? 'كل الفروع' : 'All Branches'}</option>
                  {filteredBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Navigation Items */}
      <nav aria-label="القائمة الرئيسية" className="flex-1 overflow-y-auto space-y-1 py-1">
        {visibleItems.map((item) => {
          const Icon = ICON_MAP[item.id];
          const isActive = activeSection === item.id;
          const label = lang === 'ar' ? item.ar : item.en;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed && !isMobile ? label : undefined}
              onClick={() => handleNavClick(item.id)}
              className={`glassy-nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap ${
                collapsed && !isMobile ? 'justify-center' : 'justify-between'
              } ${
                isActive
                  ? 'bg-[#5B8DEF] text-white shadow-sm'
                  : 'text-slate-700 dark:text-[#C5CBD6] hover:bg-[#5B8DEF]/15 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="glassy-nav-icon w-4 h-4 shrink-0" />
                {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
              </span>
              {item.id === 'notifications' && unreadNotificationsCount > 0 && (!collapsed || isMobile) && (
                <span className="text-xs font-mono-tabular px-1.5 py-0.5 rounded-md bg-white/20">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
        {!isInstalled && isInstallable && (!collapsed || isMobile) && (
          <button
            type="button"
            onClick={install}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#5B8DEF]/15 text-[#5B8DEF] text-xs font-semibold hover:bg-[#5B8DEF]/25 transition"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'تثبيت التطبيق (PWA)' : 'Install App'}
          </button>
        )}
        {!isInstalled && !isInstallable && isIOS && (!collapsed || isMobile) && (
          <button
            type="button"
            onClick={() => setShowIosGuide(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'تثبيت على iOS' : 'Install on iOS'}
          </button>
        )}

        {(!collapsed || isMobile) && (
          <div className="px-2 py-1.5 rounded-xl bg-slate-200/50 dark:bg-[#101B35]/50">
            <p className="text-xs font-semibold truncate">{userName}</p>
            <p className="text-[11px] text-slate-500 dark:text-[#C5CBD6] truncate">{userEmail}</p>
          </div>
        )}

        <div className={`flex items-center gap-1.5 ${collapsed && !isMobile ? 'flex-col' : 'justify-between'}`}>
          <button
            type="button"
            aria-label="تبديل المظهر"
            title={`المظهر: ${themeLabel}`}
            onClick={() => onChangeTheme(nextTheme())}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10 text-xs flex items-center gap-1.5"
          >
            {theme === 'light' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {(!collapsed || isMobile) && <span>{themeLabel}</span>}
          </button>

          <button
            type="button"
            aria-label="تبديل اللغة"
            onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
            className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10 text-xs font-medium"
          >
            {lang === 'ar' ? 'EN' : 'عربي'}
          </button>

          <button
            type="button"
            aria-label="تسجيل الخروج"
            title={lang === 'ar' ? 'تسجيل الخروج' : 'Logout'}
            onClick={onLogout}
            className="p-2 rounded-xl border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Floating AppGlassy Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 transition-all duration-200 no-print ${
          sidebarStyle === 'floating' ? 'm-3 rounded-2xl' : 'border-e border-slate-200 dark:border-white/10'
        } glass-sidebar p-3 h-[calc(100vh-1.5rem)] sticky top-3 ${
          collapsed ? 'w-[78px]' : 'w-[268px]'
        }`}
      >
        {SidebarBody(false)}
      </aside>

      {/* Mobile/Android Top Header + Slide-Over Drawer + Compact Bottom Nav */}
      <div className="md:hidden no-print">
        <div className="sticky top-0 z-30 glass-sidebar px-4 py-2.5 flex items-center justify-between border-b border-slate-200 dark:border-white/10">
          <button
            type="button"
            aria-label="فتح القائمة الجانبية"
            onClick={() => setMobileDrawerOpen(true)}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/15"
          >
            <Menu className="w-5 h-5" />
          </button>
          <ManagerLogo />
          <button
            type="button"
            aria-label="الإشعارات"
            onClick={() => handleNavClick('notifications')}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/15 relative"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1 rounded-full bg-red-600 text-white text-[10px]">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>

        {/* Slide-Over Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative z-10 w-80 max-w-[85vw] h-full glass-sidebar p-4 overflow-y-auto">
              {SidebarBody(true)}
            </div>
          </div>
        )}

        {/* Android-Style Bottom Navigation Bar (<= 15% mobile height) */}
        <nav
          aria-label="شريط التنقل السفلي"
          className="fixed bottom-0 inset-x-0 z-30 glass-sidebar border-t border-slate-200 dark:border-white/15 px-2 py-1.5 grid grid-cols-5 gap-1"
        >
          {(
            [
              { id: 'dashboard', label: 'الرئيسية', icon: Home },
              { id: 'pos', label: 'نقطة البيع', icon: ShoppingCart },
              { id: 'products', label: 'المنتجات', icon: Package },
              { id: 'reports', label: 'التقارير', icon: FileSpreadsheet },
              { id: 'settings', label: 'المزيد', icon: LayoutGrid },
            ] as Array<{ id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((b) => {
            const Icon = b.icon;
            const active = activeSection === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  b.id === 'settings' ? setMobileDrawerOpen(true) : handleNavClick(b.id)
                }
                className={`flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium ${
                  active ? 'text-[#5B8DEF]' : 'text-slate-600 dark:text-[#C5CBD6]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate">{b.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="glass-panel max-w-sm w-full rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold">تثبيت MANAGER على iPhone / iPad</h3>
            <p className="text-sm text-slate-600 dark:text-[#C5CBD6] leading-relaxed">
              1. اضغط على زر المشاركة في متصفح Safari.
              <br />
              2. اختر &quot;إضافة إلى الشاشة الرئيسية&quot; (Add to Home Screen).
            </p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2 rounded-xl bg-[#5B8DEF] text-white text-sm font-medium"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
};
