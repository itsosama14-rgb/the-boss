import type {
  BuiltInRoleKey,
  NavSectionId,
  OrganizationMember,
  PermissionKey,
} from '../types/manager';

export const ALL_PERMISSIONS: Array<{ key: PermissionKey; ar: string; en: string; group: string }> = [
  { key: 'dashboard.view', ar: 'عرض لوحة التحكم الرئيسية', en: 'View Executive Dashboard', group: 'عام' },
  { key: 'stores.manage', ar: 'إدارة المتاجر والفروع والمستودعات', en: 'Manage Stores & Branches', group: 'الهيكل' },
  { key: 'products.manage', ar: 'إدارة المنتجات والتصنيفات والباركود', en: 'Manage Products & Barcodes', group: 'الكتالوج' },
  { key: 'inventory.manage', ar: 'إدارة المخزون والجرد والتحويلات', en: 'Manage Inventory & Transfers', group: 'المخزون' },
  { key: 'pos.sell', ar: 'استخدام نقطة البيع وإنشاء الفواتير', en: 'POS Selling', group: 'المبيعات' },
  { key: 'pos.discount', ar: 'تطبيق خصومات معتمدة', en: 'Apply Discounts', group: 'المبيعات' },
  { key: 'pos.return', ar: 'معالجة المرتجعات والاسترداد', en: 'Process Returns', group: 'المبيعات' },
  { key: 'pos.negative_stock', ar: 'السماح بالبيع بالسالب استثنائياً', en: 'Allow Negative Stock', group: 'المخزون' },
  { key: 'sales.view', ar: 'عرض سجل المبيعات والفواتير', en: 'View Sales', group: 'المبيعات' },
  { key: 'sales.manage', ar: 'تعديل وإلغاء الفواتير', en: 'Manage Sales', group: 'المبيعات' },
  { key: 'purchases.manage', ar: 'إدارة المشتريات والموردين والاستلام', en: 'Manage Purchases & Suppliers', group: 'المشتريات' },
  { key: 'customers.manage', ar: 'إدارة العملاء والديون', en: 'Manage Customers', group: 'العملاء' },
  { key: 'suppliers.manage', ar: 'إدارة الموردين ومدفوعاتهم', en: 'Manage Suppliers', group: 'المشتريات' },
  { key: 'accounting.view', ar: 'عرض المحاسبة والتقارير المالية', en: 'View Accounting', group: 'المالية' },
  { key: 'accounting.manage', ar: 'إدارة الحسابات والمطابقة وإغلاق الصناديق', en: 'Manage Accounts & Reconciliation', group: 'المالية' },
  { key: 'expenses.manage', ar: 'تسجيل وإدارة المصروفات', en: 'Manage Expenses', group: 'المالية' },
  { key: 'currencies.manage', ar: 'إدارة العملات وأسعار الصرف', en: 'Manage Currencies', group: 'المالية' },
  { key: 'employees.view', ar: 'عرض الموظفين', en: 'View Employees', group: 'الإدارة' },
  { key: 'employees.manage', ar: 'إدارة الموظفين والأدوار والصلاحيات', en: 'Manage Employees & Roles', group: 'الإدارة' },
  { key: 'devices.manage', ar: 'إدارة الأجهزة والربط', en: 'Manage Devices', group: 'الإدارة' },
  { key: 'reports.view', ar: 'عرض وتصدير التقارير', en: 'View Reports', group: 'التحليلات' },
  { key: 'audit.view', ar: 'مراجعة سجل التدقيق الأمني', en: 'View Audit Logs', group: 'الأمان' },
  { key: 'settings.manage', ar: 'تعديل إعدادات النظام والنسخ الاحتياطي', en: 'Manage Settings', group: 'الإعدادات' },
];

export const BUILT_IN_ROLES: Record<
  Exclude<BuiltInRoleKey, 'custom'>,
  { nameAr: string; nameEn: string; permissions: PermissionKey[] }
> = {
  owner: {
    nameAr: 'المالك / المدير العام',
    nameEn: 'Owner / Main Manager',
    permissions: ALL_PERMISSIONS.map((p) => p.key),
  },
  accountant: {
    nameAr: 'محاسب',
    nameEn: 'Accountant',
    permissions: [
      'dashboard.view',
      'sales.view',
      'purchases.manage',
      'customers.manage',
      'suppliers.manage',
      'accounting.view',
      'accounting.manage',
      'expenses.manage',
      'reports.view',
    ],
  },
  cashier: {
    nameAr: 'كاشير / نقطة بيع',
    nameEn: 'Cashier',
    permissions: ['pos.sell', 'pos.discount', 'sales.view', 'customers.manage'],
  },
  inventory_manager: {
    nameAr: 'مدير المخزون',
    nameEn: 'Inventory Manager',
    permissions: [
      'dashboard.view',
      'products.manage',
      'inventory.manage',
      'purchases.manage',
      'reports.view',
    ],
  },
  warehouse_staff: {
    nameAr: 'موظف مستودع',
    nameEn: 'Warehouse Staff',
    permissions: ['inventory.manage', 'products.manage'],
  },
  branch_supervisor: {
    nameAr: 'مشرف فرع',
    nameEn: 'Branch Supervisor',
    permissions: [
      'dashboard.view',
      'products.manage',
      'inventory.manage',
      'pos.sell',
      'pos.discount',
      'pos.return',
      'sales.view',
      'customers.manage',
      'expenses.manage',
      'reports.view',
    ],
  },
  salesperson: {
    nameAr: 'بائع',
    nameEn: 'Salesperson',
    permissions: ['pos.sell', 'sales.view', 'customers.manage'],
  },
  purchasing_manager: {
    nameAr: 'مدير مشتريات',
    nameEn: 'Purchasing Manager',
    permissions: [
      'dashboard.view',
      'products.manage',
      'inventory.manage',
      'purchases.manage',
      'suppliers.manage',
      'reports.view',
    ],
  },
};

export const SECTION_REQUIRED_PERMISSION: Record<NavSectionId, PermissionKey[]> = {
  dashboard: ['dashboard.view', 'accounting.view', 'reports.view', 'pos.sell'],
  stores: ['stores.manage'],
  products: ['products.manage', 'inventory.manage', 'pos.sell'],
  inventory: ['inventory.manage', 'products.manage'],
  sales: ['sales.view', 'pos.sell', 'accounting.view'],
  pos: ['pos.sell'],
  purchases: ['purchases.manage', 'accounting.view'],
  customers: ['customers.manage', 'pos.sell', 'accounting.view'],
  suppliers: ['suppliers.manage', 'purchases.manage', 'accounting.view'],
  accounting: ['accounting.view', 'accounting.manage'],
  expenses: ['expenses.manage', 'accounting.view'],
  employees: ['employees.view', 'employees.manage'],
  devices: ['devices.manage'],
  reports: ['reports.view', 'accounting.view'],
  notifications: ['dashboard.view', 'pos.sell', 'accounting.view', 'inventory.manage'],
  settings: ['settings.manage', 'dashboard.view'],
};

export function hasPermission(
  member: Pick<OrganizationMember, 'roleKey' | 'permissions' | 'isActive'> | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!member || !member.isActive) return false;
  if (member.roleKey === 'owner') return true;
  return member.permissions.includes(permission);
}

export function canAccessSection(
  member: Pick<OrganizationMember, 'roleKey' | 'permissions' | 'isActive'> | null | undefined,
  section: NavSectionId,
): boolean {
  if (!member || !member.isActive) return false;
  if (member.roleKey === 'owner') return true;
  const anyOf = SECTION_REQUIRED_PERMISSION[section];
  return anyOf.some((perm) => member.permissions.includes(perm));
}

export function canAccessStore(
  member: Pick<OrganizationMember, 'roleKey' | 'storeIds' | 'isActive'> | null | undefined,
  storeId: string,
): boolean {
  if (!member || !member.isActive) return false;
  if (member.roleKey === 'owner') return true;
  if (!member.storeIds || member.storeIds.length === 0) return true;
  return member.storeIds.includes(storeId);
}

export function canAccessBranch(
  member: Pick<OrganizationMember, 'roleKey' | 'branchIds' | 'isActive'> | null | undefined,
  branchId: string,
): boolean {
  if (!member || !member.isActive) return false;
  if (member.roleKey === 'owner') return true;
  if (!member.branchIds || member.branchIds.length === 0) return true;
  return member.branchIds.includes(branchId);
}

export function canModifyMemberPermissions(
  actor: Pick<OrganizationMember, 'uid' | 'roleKey' | 'permissions' | 'isActive'>,
  targetUid: string,
  newRoleKey: string,
): { allowed: boolean; reasonAr?: string } {
  if (!actor.isActive) {
    return { allowed: false, reasonAr: 'حسابك معطل حالياً.' };
  }
  if (actor.roleKey === 'owner') {
    return { allowed: true };
  }
  if (actor.uid === targetUid) {
    return { allowed: false, reasonAr: 'لا يمكنك رفع أو تعديل صلاحياتك بنفسك.' };
  }
  if (!actor.permissions.includes('employees.manage')) {
    return { allowed: false, reasonAr: 'ليست لديك صلاحية إدارة الموظفين.' };
  }
  if (newRoleKey === 'owner') {
    return { allowed: false, reasonAr: 'لا يمكن منح دور المالك إلا من خلال المالك نفسه.' };
  }
  return { allowed: true };
}
