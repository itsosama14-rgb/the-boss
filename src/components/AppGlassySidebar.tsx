import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronDown,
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
  Search,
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
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
import { buildSidebarGroups } from '../utils/sidebarCatalog';
import { getSectionIconClasses, UTILITY_ICON_COLORS } from '../utils/iconColors';
import { buildDropdownVariants, MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ManagerLogo } from './ManagerLogo';
import { MotionDrawer, MotionModal, useCanHover } from './MotionPrimitives';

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
  onOpenGlobalSearch?: () => void;
  unreadNotificationsCount: number;
  isOnline?: boolean;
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
  onOpenGlobalSearch,
  unreadNotificationsCount,
  isOnline = true,
  onLogout,
  sidebarStyle = 'floating',
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [pageQuery, setPageQuery] = useState('');
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    id: NavSectionId;
    label: string;
    top: number;
    left: number;
    right: number;
  } | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();

  const groupedSections = useMemo(
    () => buildSidebarGroups(member, lang, pageQuery),
    [member, lang, pageQuery],
  );

  const filteredBranches = selectedStoreId
    ? branches.filter((b) => b.storeId === selectedStoreId)
    : branches;

  const isDarkMode = theme === 'dark';

  const handleToggleNightMode = () => {
    onChangeTheme(isDarkMode ? 'light' : 'dark');
  };

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileDrawerOpen(false);
  };

  const userInitial = (userName.trim()[0] || userEmail.trim()[0] || 'م').toUpperCase();

  const renderSidebarBody = (isMobile = false) => {
    const isExpanded = !collapsed || isMobile;

    return (
      <div className="flex flex-col h-full justify-between gap-3">
        {/* Top Header + Brand + Search */}
        <div className="space-y-3">
          <div className={`flex items-center ${isExpanded ? 'justify-between' : 'justify-center'} gap-2 px-1 relative`}>
            <ManagerLogo compact={!isExpanded} />
            {!isMobile ? (
              <button
                type="button"
                aria-label={collapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
                onClick={() => setCollapsed((c) => !c)}
                className={`w-7 h-7 rounded-full ios-glass-icon flex items-center justify-center hover:scale-105 transition shrink-0 ${
                  collapsed ? 'absolute -left-5 top-1 z-20' : ''
                }`}
              >
                {collapsed ? (
                  lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5 relative z-10" /> : <ChevronRight className="w-3.5 h-3.5 relative z-10" />
                ) : lang === 'ar' ? (
                  <ChevronRight className="w-3.5 h-3.5 relative z-10" />
                ) : (
                  <ChevronLeft className="w-3.5 h-3.5 relative z-10" />
                )}
              </button>
            ) : (
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-2 rounded-xl ios-glass-icon hover:brightness-105"
              >
                <X className="w-5 h-5 relative z-10" />
              </button>
            )}
          </div>

          {/* Glassy Page Search Bar (Expanded) / Search Trigger (Collapsed) */}
          {isExpanded ? (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#0F6B5B]/70 dark:text-[#7FE0C7]/75 absolute top-2.5 right-3 pointer-events-none" />
              <label htmlFor={isMobile ? 'sidebar-page-search-mobile' : 'sidebar-page-search'} className="sr-only">
                البحث في صفحات المنصة
              </label>
              <input
                id={isMobile ? 'sidebar-page-search-mobile' : 'sidebar-page-search'}
                type="text"
                value={pageQuery}
                onChange={(e) => setPageQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث في الصفحات...' : 'Search pages...'}
                className="w-full rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/65 dark:bg-[#0B1D17]/55 pr-9 pl-12 py-2 text-xs placeholder:text-slate-400 dark:placeholder:text-[#B8D6CD]/60 focus:outline-none focus:ring-2 focus:ring-[#1CA88A]/60 transition"
              />
              {pageQuery ? (
                <button
                  type="button"
                  aria-label="مسح بحث القائمة"
                  onClick={() => setPageQuery('')}
                  className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded-lg text-[10px] text-slate-500 hover:bg-emerald-900/10 dark:hover:bg-white/10"
                >
                  مسح
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenGlobalSearch}
                  title="البحث الشامل (Ctrl+K)"
                  className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded-lg border border-emerald-900/15 dark:border-[#7FE0C7]/25 text-[10px] font-mono-tabular text-slate-500 dark:text-[#B8D6CD] hover:border-[#1CA88A]"
                >
                  ⌘K
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              aria-label="البحث الشامل"
              title="البحث الشامل (Ctrl+K)"
              onClick={onOpenGlobalSearch}
              className={`w-full h-10 rounded-2xl ios-glass-icon ${UTILITY_ICON_COLORS.search.glassTint} ${UTILITY_ICON_COLORS.search.iconText} flex items-center justify-center hover:scale-[1.03] transition`}
            >
              <Search className="w-4 h-4 relative z-10" />
            </button>
          )}

          {/* Organization / Store / Branch Selectors */}
          {isExpanded && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor={isMobile ? 'sidebar-org-select-m' : 'sidebar-org-select'} className="sr-only">
                  اختيار المنشأة
                </label>
                <select
                  id={isMobile ? 'sidebar-org-select-m' : 'sidebar-org-select'}
                  value={activeOrg.id}
                  onChange={(e) => onSelectOrg(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/75 px-2.5 py-1.5 text-xs font-medium truncate"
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
                  className="px-2.5 py-1.5 rounded-xl ios-glass-icon text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-bold hover:brightness-105 shrink-0"
                >
                  +
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label htmlFor={isMobile ? 'sidebar-store-select-m' : 'sidebar-store-select'} className="sr-only">
                    اختيار المتجر
                  </label>
                  <select
                    id={isMobile ? 'sidebar-store-select-m' : 'sidebar-store-select'}
                    value={selectedStoreId}
                    onChange={(e) => onSelectStore(e.target.value)}
                    className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/75 px-2 py-1.5 text-[11px] truncate"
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
                  <label htmlFor={isMobile ? 'sidebar-branch-select-m' : 'sidebar-branch-select'} className="sr-only">
                    اختيار الفرع
                  </label>
                  <select
                    id={isMobile ? 'sidebar-branch-select-m' : 'sidebar-branch-select'}
                    value={selectedBranchId}
                    onChange={(e) => onSelectBranch(e.target.value)}
                    className="w-full rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/75 dark:bg-[#0B1D17]/75 px-2 py-1.5 text-[11px] truncate"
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

        {/* Grouped Navigation Items with Sliding Glass Highlight */}
        <nav aria-label="القائمة الرئيسية" className="flex-1 overflow-y-auto space-y-3 py-1 pr-0.5">
          {groupedSections.length === 0 ? (
            <p className="text-xs text-center text-slate-400 py-4">لا توجد صفحات مطابقة</p>
          ) : (
            groupedSections.map((group) => {
              const isGroupCollapsed = Boolean(collapsedGroups[group.id]) && !pageQuery.trim() && isExpanded;
              return (
                <div key={group.id} className="space-y-1">
                  {isExpanded ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={!isGroupCollapsed}
                      className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:text-[#B8D6CD]/75 hover:text-[#0B1D17] dark:hover:text-white transition"
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform duration-200 ${
                          isGroupCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                      />
                    </button>
                  ) : (
                    <div className="mx-3 border-t border-emerald-900/15 dark:border-[#7FE0C7]/15 my-1.5" />
                  )}

                  <AnimatePresence initial={false}>
                    {!isGroupCollapsed && (
                      <motion.div
                        key={`group_${group.id}`}
                        initial={reduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                        animate={{
                          opacity: 1,
                          height: 'auto',
                          transition: { duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE },
                        }}
                        exit={
                          reduced
                            ? { opacity: 0, transition: { duration: 0.01 } }
                            : { opacity: 0, height: 0, transition: { duration: 0.16, ease: MOTION_EASE } }
                        }
                        style={{ overflow: isExpanded ? 'hidden' : 'visible' }}
                        className="space-y-1"
                      >
                        {group.items.map((item) => {
                          const Icon = ICON_MAP[item.id];
                          const isActive = activeSection === item.id;
                          const hasNotifBadge = item.id === 'notifications' && unreadNotificationsCount > 0;
                          const badgeSuffix = hasNotifBadge ? ` (${unreadNotificationsCount})` : '';

                          return (
                            <div
                              key={item.id}
                              className="relative"
                              onMouseEnter={(e) => {
                                if (!isExpanded && canHover) {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setHoveredTooltip({
                                    id: item.id,
                                    label: `${item.label}${badgeSuffix}`,
                                    top: rect.top + rect.height / 2,
                                    left: rect.left,
                                    right: rect.right,
                                  });
                                }
                              }}
                              onMouseLeave={() =>
                                setHoveredTooltip((curr) => (curr?.id === item.id ? null : curr))
                              }
                            >
                              <motion.button
                                type="button"
                                aria-current={isActive ? 'page' : undefined}
                                title={!isExpanded ? item.label : undefined}
                                onClick={() => {
                                  setHoveredTooltip(null);
                                  handleNavClick(item.id);
                                }}
                                whileHover={
                                  canHover && !reduced && isExpanded
                                    ? {
                                        x: lang === 'ar' ? -3 : 3,
                                        transition: { duration: 0.15, ease: MOTION_EASE },
                                      }
                                    : undefined
                                }
                                whileTap={!reduced ? { scale: 0.985 } : undefined}
                                className={`glassy-nav-item relative w-full flex items-center gap-3 px-3 py-2 rounded-2xl text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                                  !isExpanded ? 'justify-center px-0' : 'justify-between'
                                } ${
                                  isActive
                                    ? 'text-white'
                                    : 'text-slate-700 dark:text-[#B8D6CD] hover:text-[#0B1D17] dark:hover:text-white hover:bg-white/65 dark:hover:bg-[#0F6B5B]/25 hover:shadow-[0_6px_18px_-8px_rgba(28,168,138,0.4)]'
                                }`}
                              >
                                {isActive && (
                                  <motion.span
                                    layoutId={isMobile ? 'mobile-drawer-active-pill' : 'sidebar-active-pill'}
                                    transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                                    aria-hidden="true"
                                    className="absolute inset-0 rounded-2xl bg-gradient-to-l from-[#0F6B5B] via-[#1CA88A] to-[#4CD2B0] shadow-[0_10px_24px_-8px_rgba(15,107,91,0.55)] pointer-events-none"
                                  />
                                )}

                                <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0 transition ${
                                      isActive
                                        ? 'bg-white/20 border border-white/40 text-white shadow-inner'
                                        : getSectionIconClasses(item.id, false)
                                    }`}
                                  >
                                    <Icon className="glassy-nav-icon w-4 h-4 relative z-10" />
                                  </span>
                                  {isExpanded && <span className="truncate">{item.label}</span>}
                                </span>

                                {hasNotifBadge && isExpanded && (
                                  <span className="relative z-10 text-[11px] font-mono-tabular px-2 py-0.5 rounded-full bg-red-500 text-white shadow-sm">
                                    {unreadNotificationsCount}
                                  </span>
                                )}

                                {hasNotifBadge && !isExpanded && (
                                  <span className="absolute top-1.5 right-2.5 z-10 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#0B1D17]" />
                                )}
                              </motion.button>
                            </div>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </nav>

        {/* Footer: PWA Install, Night Mode Switch, Language, Profile & Logout */}
        <div className="pt-3 border-t border-emerald-900/15 dark:border-[#7FE0C7]/15 space-y-2.5">
          {!isInstalled && isInstallable && isExpanded && (
            <button
              type="button"
              onClick={install}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-[#1CA88A]/15 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-semibold hover:bg-[#1CA88A]/25 transition whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'تثبيت التطبيق (PWA)' : 'Install App'}
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && isExpanded && (
            <button
              type="button"
              onClick={() => setShowIosGuide(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-2xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-xs font-medium whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'تثبيت على iOS' : 'Install on iOS'}
            </button>
          )}

          {/* Night Mode Toggle Switch Row */}
          {isExpanded ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-2xl bg-white/55 dark:bg-[#0B1D17]/50 border border-emerald-900/12 dark:border-[#7FE0C7]/15">
              <button
                type="button"
                aria-label="تبديل المظهر"
                onClick={handleToggleNightMode}
                className="flex-1 flex items-center justify-between gap-2 text-xs font-medium"
              >
                <span className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg ios-glass-icon flex items-center justify-center shrink-0">
                    {isDarkMode ? (
                      <Moon className="w-3.5 h-3.5 text-[#7FE0C7] relative z-10" />
                    ) : (
                      <Sun className="w-3.5 h-3.5 text-amber-500 relative z-10" />
                    )}
                  </span>
                  <span>{lang === 'ar' ? 'الوضع الليلي' : 'Night mode'}</span>
                </span>
                <span
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                    isDarkMode ? 'bg-[#1CA88A] justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                </span>
              </button>

              <button
                type="button"
                aria-label="تبديل اللغة"
                onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
                className="px-2 py-1 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-[11px] font-semibold hover:bg-white/60 dark:hover:bg-[#0F6B5B]/30 shrink-0"
              >
                {lang === 'ar' ? 'EN' : 'عربي'}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                aria-label="تبديل المظهر"
                title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                onClick={handleToggleNightMode}
                className="w-10 h-10 rounded-2xl ios-glass-icon flex items-center justify-center hover:scale-105 transition"
              >
                {isDarkMode ? (
                  <Moon className="w-4 h-4 text-[#7FE0C7] relative z-10" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500 relative z-10" />
                )}
              </button>
            </div>
          )}

          {/* User Profile Card + Logout */}
          {isExpanded ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-2xl bg-[#CFF5EA]/45 dark:bg-[#0B1D17]/70 border border-emerald-900/12 dark:border-[#7FE0C7]/15">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative w-8 h-8 rounded-full ios-glass-icon-active text-white text-xs font-bold flex items-center justify-center shrink-0">
                  <span className="relative z-10">{userInitial}</span>
                  <span
                    title={isOnline ? 'متصل بالسحابة' : 'وضع عدم الاتصال'}
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#0B1D17] ${
                      isOnline ? 'bg-[#1CA88A]' : 'bg-amber-500'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{userName}</p>
                  <p className="text-[11px] text-slate-600 dark:text-[#B8D6CD] truncate">{userEmail}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="تسجيل الخروج"
                title={lang === 'ar' ? 'تسجيل الخروج' : 'Logout'}
                onClick={onLogout}
                className="p-1.5 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/15 shrink-0 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <div
                title={`${userName} (${isOnline ? 'متصل' : 'غير متصل'})`}
                className="relative w-9 h-9 rounded-full ios-glass-icon-active text-white text-xs font-bold flex items-center justify-center"
              >
                <span className="relative z-10">{userInitial}</span>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#0B1D17] ${
                    isOnline ? 'bg-[#1CA88A]' : 'bg-amber-500'
                  }`}
                />
              </div>
              <button
                type="button"
                aria-label="تسجيل الخروج"
                title={lang === 'ar' ? 'تسجيل الخروج' : 'Logout'}
                onClick={onLogout}
                className="w-9 h-9 rounded-2xl ios-glass-icon text-red-600 dark:text-red-400 hover:bg-red-500/15 flex items-center justify-center"
              >
                <LogOut className="w-4 h-4 relative z-10" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop & Tablet Floating Glassy Sidebar V5 */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 78 : 272 }}
        transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
        className={`hidden md:flex flex-col shrink-0 no-print relative z-20 ${
          sidebarStyle === 'floating'
            ? collapsed
              ? 'm-3 rounded-full px-2.5 py-4'
              : 'm-3 rounded-[26px] p-3.5'
            : 'border-e border-emerald-900/10 dark:border-[#7FE0C7]/15 p-3'
        } glass-sidebar h-[calc(100vh-1.5rem)] sticky top-3`}
      >
        {renderSidebarBody(false)}
      </motion.aside>

      {/* Smooth Collapsed Dock Tooltip (non-clipping fixed layer) */}
      <AnimatePresence>
        {collapsed && hoveredTooltip && (
          <motion.div
            key={`tooltip_${hoveredTooltip.id}`}
            role="tooltip"
            variants={buildDropdownVariants(reduced)}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{
              top: hoveredTooltip.top,
              ...(lang === 'ar'
                ? { right: `calc(100vw - ${hoveredTooltip.left}px + 12px)` }
                : { left: `${hoveredTooltip.right + 12}px` }),
              transform: 'translateY(-50%)',
            }}
            className="hidden md:block pointer-events-none fixed z-50 px-3 py-1.5 rounded-xl glass-sidebar text-xs font-semibold whitespace-nowrap shadow-xl"
          >
            {hoveredTooltip.label}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile/Android Top Header + Slide-Over Drawer + Compact Bottom Nav */}
      <div className="md:hidden no-print">
        <div className="sticky top-0 z-30 glass-sidebar px-4 py-2.5 flex items-center justify-between border-b border-emerald-900/10 dark:border-[#7FE0C7]/15">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            aria-label="فتح القائمة الجانبية"
            onClick={() => setMobileDrawerOpen(true)}
            className="p-2 rounded-xl ios-glass-icon"
          >
            <Menu className="w-5 h-5 relative z-10" />
          </motion.button>
          <ManagerLogo />
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            aria-label="الإشعارات"
            onClick={() => handleNavClick('notifications')}
            className="p-2 rounded-xl ios-glass-icon relative"
          >
            <Bell className="w-4 h-4 relative z-10" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1 rounded-full bg-red-600 text-white text-[10px]">
                {unreadNotificationsCount}
              </span>
            )}
          </motion.button>
        </div>

        {/* Slide-Over Mobile Drawer with AnimatePresence */}
        <MotionDrawer
          isOpen={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          lang={lang}
          ariaLabel="القائمة الجانبية"
        >
          <div className="w-72 max-w-[85vw] h-full glass-sidebar p-4">
            {renderSidebarBody(true)}
          </div>
        </MotionDrawer>

        {/* Android-Style Bottom Navigation Bar (<= 15% mobile height) */}
        <nav
          aria-label="شريط التنقل السفلي"
          className="fixed bottom-0 inset-x-0 z-30 glass-sidebar border-t border-emerald-900/10 dark:border-[#7FE0C7]/15 px-2 py-1.5 grid grid-cols-5 gap-1"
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
              <motion.button
                key={b.id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() =>
                  b.id === 'settings' ? setMobileDrawerOpen(true) : handleNavClick(b.id)
                }
                className={`relative flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium ${
                  active ? 'text-[#0F6B5B] dark:text-[#7FE0C7]' : 'text-slate-600 dark:text-[#B8D6CD]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-active-pill"
                    transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-[#1CA88A]/12 pointer-events-none"
                  />
                )}
                <span
                  className={`relative z-10 w-7 h-7 rounded-xl flex items-center justify-center mb-0.5 ${
                    getSectionIconClasses(b.id, active)
                  }`}
                >
                  <Icon className="w-4 h-4 relative z-10" />
                </span>
                <span className="relative z-10 truncate">{b.label}</span>
              </motion.button>
            );
          })}
        </nav>
      </div>

      <MotionModal
        isOpen={showIosGuide}
        onClose={() => setShowIosGuide(false)}
        ariaLabel="تثبيت MANAGER على iPhone / iPad"
      >
        <div className="glass-panel max-w-sm w-full rounded-2xl p-6 space-y-4">
          <h3 className="text-lg font-bold">تثبيت MANAGER على iPhone / iPad</h3>
          <p className="text-sm text-slate-600 dark:text-[#B8D6CD] leading-relaxed">
            1. اضغط على زر المشاركة في متصفح Safari.
            <br />
            2. اختر &quot;إضافة إلى الشاشة الرئيسية&quot; (Add to Home Screen).
          </p>
          <button
            type="button"
            onClick={() => setShowIosGuide(false)}
            className="w-full py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-medium"
          >
            إغلاق
          </button>
        </div>
      </MotionModal>
    </>
  );
};
