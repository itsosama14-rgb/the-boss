import type { AppLang, NavSectionId, OrganizationMember } from '../types/manager';
import { arabicMatch, NAV_ITEMS } from './i18n';
import { canAccessSection } from './rbac';

export interface SidebarGroup {
  id: 'main' | 'operations' | 'management';
  labelAr: string;
  labelEn: string;
  items: NavSectionId[];
}

export const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    id: 'main',
    labelAr: 'الأساسية',
    labelEn: 'MAIN',
    items: ['dashboard', 'pos', 'sales', 'customers'],
  },
  {
    id: 'operations',
    labelAr: 'المخزون والمشتريات',
    labelEn: 'WORKSPACE',
    items: ['products', 'inventory', 'purchases', 'suppliers', 'stores'],
  },
  {
    id: 'management',
    labelAr: 'المالية والإدارة',
    labelEn: 'MANAGEMENT',
    items: ['accounting', 'expenses', 'reports', 'employees', 'devices', 'notifications', 'settings'],
  },
];

export interface FilteredSidebarGroup {
  id: SidebarGroup['id'];
  label: string;
  items: Array<{ id: NavSectionId; ar: string; en: string; label: string }>;
}

export function buildSidebarGroups(
  member: Pick<OrganizationMember, 'roleKey' | 'permissions' | 'isActive'>,
  lang: AppLang,
  searchQuery = '',
): FilteredSidebarGroup[] {
  const navMap = new Map(NAV_ITEMS.map((item) => [item.id, item]));
  const needle = searchQuery.trim();

  return SIDEBAR_GROUPS.map((group) => {
    const items = group.items
      .filter((id) => canAccessSection(member, id))
      .map((id) => {
        const def = navMap.get(id)!;
        const label = lang === 'ar' ? def.ar : def.en;
        return { ...def, label };
      })
      .filter((item) => {
        if (!needle) return true;
        return arabicMatch(item.ar, needle) || arabicMatch(item.en, needle);
      });

    return {
      id: group.id,
      label: lang === 'ar' ? group.labelAr : group.labelEn,
      items,
    };
  }).filter((g) => g.items.length > 0);
}
