import { getStoredEmployeeSession, supabase } from '../lib/supabase';
import type {
  AppLang,
  AuditLogRecord,
  BarcodeRecord,
  Branch,
  BusinessType,
  CashSession,
  Category,
  CurrencyConfig,
  Customer,
  DesignConfig,
  DeviceRecord,
  EmployeeAccessRequest,
  EmployeeProfile,
  ExpenseRecord,
  FinancialAccount,
  InvoiceConfig,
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
  StockMovementType,
  StockTransfer,
  Store,
  Supplier,
  ThemeMode,
  UserProfile,
  Warehouse,
} from '../types/manager';
import { BUILT_IN_ROLES } from '../utils/rbac';
import { CURRENCY_CATALOG, DEFAULT_PAYMENT_METHODS } from '../utils/i18n';
import { stripUndefined } from '../utils/firestoreSanitize';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function generateUuid(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function makeId(_prefix?: string): string {
  return generateUuid();
}

export function toNullableUuid(value: unknown): string | null {
  return isUuid(value) ? value.trim() : null;
}

export function generateEmploymentCode(indexHint = 0): string {
  const base = 100000 + Math.floor(Math.random() * 899999);
  const shifted = ((base - 100000 + Math.abs(indexHint) * 137) % 900000) + 100000;
  return String(shifted);
}

export async function checkEmploymentCodeAvailable(code: string): Promise<boolean> {
  const clean = code.trim();
  return /^\d{6}$/.test(clean);
}

export async function generateUniqueEmploymentCodeFromDb(indexHint = 0): Promise<string> {
  return generateEmploymentCode(indexHint);
}

export const DEFAULT_DESIGN_CONFIG: DesignConfig = {
  primaryColor: '#0B1D17',
  accentColor: '#1CA88A',
  surfaceOpacity: 78,
  glassBlurPx: 18,
  cornerRadiusPx: 16,
  sidebarStyle: 'floating',
  density: 'comfortable',
  showStoreBanner: true,
  customHeaderTitle: 'MANAGER',
};

export const DEFAULT_INVOICE_CONFIG: InvoiceConfig = {
  headerTitle: 'فاتورة ضريبية / مبيعات',
  headerSubtitle: 'شكراً لتعاملكم معنا',
  footerNote: 'البضاعة المباعة ترد وتستبدل خلال 14 يوماً وفق الشروط.',
  showTaxNumber: false,
  taxNumber: '',
  showBarcode: true,
  showCashierName: true,
  showCustomerDebt: true,
  paperSize: '80mm',
};

function requireClient() {
  if (!supabase) {
    throw new Error(
      'لم يتم تكوين مفتاح Supabase العام (VITE_SUPABASE_ANON_KEY) بعد.',
    );
  }
  return supabase;
}

const USER_PREFS_STORAGE_PREFIX = 'manager_user_prefs_v1_';

interface LocalUserPrefs {
  displayName?: string;
  preferredTheme?: ThemeMode;
  preferredLang?: AppLang;
  defaultOrgId?: string;
  mfaEnabled?: boolean;
}

function readLocalUserPrefs(uid: string): LocalUserPrefs {
  if (typeof window === 'undefined' || !uid) return {};
  try {
    const raw = window.localStorage.getItem(`${USER_PREFS_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalUserPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalUserPrefs(uid: string, patch: LocalUserPrefs): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const current = readLocalUserPrefs(uid);
    const merged: LocalUserPrefs = { ...current, ...patch };
    window.localStorage.setItem(`${USER_PREFS_STORAGE_PREFIX}${uid}`, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export interface OrganizationSettingsBlob {
  businessType?: BusinessType;
  ownerEmail?: string;
  taxRate?: number;
  setupCompleted?: boolean;
  invoiceConfig?: InvoiceConfig;
  designConfig?: DesignConfig;
  accountMeta?: Record<
    string,
    {
      uiType?: 'cash' | 'bank';
      balance?: number;
      storeId?: string;
      currency?: string;
      reconciledBalance?: number;
      lastReconciledAt?: string;
    }
  >;
  productMeta?: Record<
    string,
    {
      storeId?: string;
      description?: string;
      barcodeType?: Product['barcodeType'];
      brand?: string;
      wholesalePrice?: number;
      taxRate?: number;
      supplierId?: string;
      imageUrl?: string;
      hasVariants?: boolean;
      expiryDate?: string;
    }
  >;
  collections?: Record<string, Array<Record<string, unknown>>>;
}

function normalizeSettingsBlob(raw: unknown): OrganizationSettingsBlob {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return raw as OrganizationSettingsBlob;
}

/**
 * Builds the exact PostgreSQL INSERT payload matching the live `public.organizations` schema:
 * (`id`, `name`, `base_currency`, `settings`, `created_by`).
 * Never emits non-existent columns (`business_type`, `owner_id`, `owner_email`, `tax_rate`, etc.).
 */
export function buildOrganizationInsertPayload(params: {
  orgId: string;
  name: string;
  baseCurrency: string;
  createdByUid: string;
  settings: OrganizationSettingsBlob;
}): {
  id: string;
  name: string;
  base_currency: string;
  created_by: string;
  settings: OrganizationSettingsBlob;
} {
  return {
    id: params.orgId,
    name: params.name.trim(),
    base_currency: params.baseCurrency,
    created_by: params.createdByUid,
    settings: stripUndefined(params.settings as unknown as Record<string, unknown>) as OrganizationSettingsBlob,
  };
}

/**
 * Builds the exact PostgreSQL UPDATE payload matching the live `public.organizations` schema:
 * (`name?`, `base_currency?`, `settings?`, `updated_at`).
 */
export function buildOrganizationSettingsUpdatePayload(
  existingSettings: unknown,
  updates: Partial<
    Pick<Organization, 'name' | 'businessType' | 'baseCurrency' | 'taxRate' | 'invoiceConfig' | 'designConfig'>
  >,
): {
  name?: string;
  base_currency?: string;
  settings: OrganizationSettingsBlob;
  updated_at: string;
} {
  const prevSettings = normalizeSettingsBlob(existingSettings);
  const nextSettings: OrganizationSettingsBlob = {
    ...prevSettings,
  };
  if (updates.businessType !== undefined) nextSettings.businessType = updates.businessType;
  if (updates.taxRate !== undefined) nextSettings.taxRate = updates.taxRate;
  if (updates.invoiceConfig !== undefined) {
    nextSettings.invoiceConfig = stripUndefined(
      updates.invoiceConfig as unknown as Record<string, unknown>,
    ) as unknown as InvoiceConfig;
  }
  if (updates.designConfig !== undefined) {
    nextSettings.designConfig = stripUndefined(
      updates.designConfig as unknown as Record<string, unknown>,
    ) as unknown as DesignConfig;
  }

  const mapped: {
    name?: string;
    base_currency?: string;
    settings: OrganizationSettingsBlob;
    updated_at: string;
  } = {
    settings: stripUndefined(nextSettings as unknown as Record<string, unknown>) as OrganizationSettingsBlob,
    updated_at: new Date().toISOString(),
  };
  if (updates.name !== undefined) mapped.name = updates.name.trim();
  if (updates.baseCurrency !== undefined) mapped.base_currency = updates.baseCurrency;
  return mapped;
}

export function mapOrganizationRow(row: Record<string, unknown>): Organization {
  const settings = normalizeSettingsBlob(row.settings);
  const rowBusinessType = typeof row.business_type === 'string' ? row.business_type : undefined;
  return {
    id: String(row.id || ''),
    name: String(row.name || ''),
    businessType: ((rowBusinessType || settings.businessType || 'general') as BusinessType),
    ownerId: String(row.created_by || row.owner_id || ''),
    ownerEmail:
      (typeof row.owner_email === 'string' && row.owner_email) ||
      settings.ownerEmail ||
      undefined,
    baseCurrency: String(row.base_currency || 'ILS'),
    taxRate: Number(row.tax_rate ?? settings.taxRate ?? 0),
    setupCompleted:
      row.setup_completed !== undefined
        ? Boolean(row.setup_completed)
        : settings.setupCompleted !== undefined
          ? Boolean(settings.setupCompleted)
          : true,
    invoiceConfig:
      (row.invoice_config as InvoiceConfig | undefined) ||
      settings.invoiceConfig ||
      undefined,
    designConfig:
      (row.design_config as DesignConfig | undefined) ||
      settings.designConfig ||
      undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const client = requireClient();
  const localPrefs = readLocalUserPrefs(params.uid);
  const { data: existing, error: selErr } = await client
    .from('profiles')
    .select('id, full_name, phone, locale, created_at, updated_at')
    .eq('id', params.uid)
    .maybeSingle();

  if (selErr) {
    throw new Error(`تعذر قراءة ملف المستخدم: ${selErr.message}`);
  }

  if (existing) {
    const resolvedLang: AppLang =
      localPrefs.preferredLang || (existing.locale === 'en' ? 'en' : 'ar');
    return {
      uid: existing.id,
      email: params.email,
      displayName: existing.full_name || localPrefs.displayName || params.displayName || params.email.split('@')[0] || 'المدير',
      preferredTheme: localPrefs.preferredTheme || 'dark',
      preferredLang: resolvedLang,
      defaultOrgId: localPrefs.defaultOrgId,
      mfaEnabled: localPrefs.mfaEnabled ?? true,
      createdAt: existing.created_at,
      updatedAt: existing.updated_at,
    };
  }

  const safeName = params.displayName || params.email.split('@')[0] || 'المدير';
  const safeLocale = localPrefs.preferredLang || 'ar';
  const { error: insErr } = await client.from('profiles').insert({
    id: params.uid,
    full_name: safeName,
    locale: safeLocale,
  });

  if (insErr && insErr.code !== '23505') {
    throw new Error(`تعذر إنشاء ملف المستخدم: ${insErr.message}`);
  }

  writeLocalUserPrefs(params.uid, {
    displayName: safeName,
    preferredTheme: localPrefs.preferredTheme || 'dark',
    preferredLang: safeLocale,
    mfaEnabled: localPrefs.mfaEnabled ?? true,
  });

  return {
    uid: params.uid,
    email: params.email,
    displayName: safeName,
    preferredTheme: localPrefs.preferredTheme || 'dark',
    preferredLang: safeLocale,
    defaultOrgId: localPrefs.defaultOrgId,
    mfaEnabled: localPrefs.mfaEnabled ?? true,
  };
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<
    Pick<UserProfile, 'displayName' | 'preferredTheme' | 'preferredLang' | 'defaultOrgId' | 'mfaEnabled'>
  >,
): Promise<void> {
  writeLocalUserPrefs(uid, updates);

  const client = requireClient();
  const profilePatch: Record<string, unknown> = {};
  if (updates.displayName !== undefined) profilePatch.full_name = updates.displayName.trim() || 'المدير';
  if (updates.preferredLang !== undefined) profilePatch.locale = updates.preferredLang;

  if (Object.keys(profilePatch).length > 0) {
    profilePatch.updated_at = new Date().toISOString();
    const { error } = await client.from('profiles').update(profilePatch).eq('id', uid);
    if (error) {
      throw new Error(`تعذر تحديث تفضيلات المستخدم: ${error.message}`);
    }
  }
}

export async function listUserOrganizations(uid: string): Promise<OrgLink[]> {
  const client = requireClient();
  const [ownedRes, memberRes] = await Promise.all([
    client
      .from('organizations')
      .select('id, name, created_at')
      .eq('created_by', uid)
      .is('deleted_at', null)
      .limit(50),
    client
      .from('members')
      .select('org_id, role, created_at')
      .eq('user_id', uid)
      .eq('is_active', true)
      .is('deleted_at', null)
      .limit(50),
  ]);

  if (ownedRes.error && memberRes.error) {
    throw new Error(`تعذر جلب المنشآت: ${ownedRes.error.message || memberRes.error.message}`);
  }

  const orgMap = new Map<string, OrgLink>();

  for (const row of ownedRes.data || []) {
    orgMap.set(row.id, {
      orgId: row.id,
      orgName: row.name,
      roleKey: 'owner',
      createdAt: row.created_at,
    });
  }

  const memberMissingIds = (memberRes.data || [])
    .map((m) => m.org_id)
    .filter((id) => Boolean(id) && !orgMap.has(id));

  if (memberMissingIds.length > 0) {
    const { data: extraOrgs, error: extraErr } = await client
      .from('organizations')
      .select('id, name, created_at')
      .in('id', memberMissingIds)
      .is('deleted_at', null);

    if (extraErr && orgMap.size === 0) {
      throw new Error(`تعذر جلب بيانات المنشآت: ${extraErr.message}`);
    }

    const extraOrgNames = new Map((extraOrgs || []).map((o) => [o.id, o]));
    for (const mem of memberRes.data || []) {
      if (!orgMap.has(mem.org_id)) {
        const orgRow = extraOrgNames.get(mem.org_id);
        if (!orgRow) continue;
        orgMap.set(mem.org_id, {
          orgId: mem.org_id,
          orgName: orgRow.name || 'المتجر',
          roleKey: mem.role || 'cashier',
          createdAt: mem.created_at,
        });
      }
    }
  }

  return Array.from(orgMap.values());
}

export interface WizardSetupPayload {
  uid: string;
  email: string;
  displayName: string;
  orgName: string;
  businessType: BusinessType;
  firstStoreName: string;
  firstStorePhone: string;
  firstStoreAddress: string;
  baseCurrency: string;
  taxRate: number;
  branches: Array<{ name: string; address: string; phone: string }>;
  warehouses: Array<{ name: string; branchIndex: number }>;
  initialEmployees: Array<{
    name: string;
    email: string;
    phone: string;
    employmentCode?: string;
    roleKey: string;
    pinHash?: string;
    pinSalt?: string;
  }>;
  enabledPaymentTypes: string[];
  deviceId: string;
}

export async function createOrganizationFromWizard(payload: WizardSetupPayload): Promise<string> {
  const client = requireClient();
  const orgId = generateUuid();
  const storeId = generateUuid();
  const nowIso = new Date().toISOString();
  const safeDisplayName = payload.displayName.trim() || payload.email.split('@')[0] || 'المدير';
  const safeTaxRate = Number.isFinite(payload.taxRate) ? Math.min(100, Math.max(0, payload.taxRate)) : 0;
  const safeDeviceId = /^[a-zA-Z0-9_-]{1,128}$/.test(payload.deviceId) ? payload.deviceId : generateUuid();

  const storeDoc: Store = {
    id: storeId,
    orgId,
    createdBy: payload.uid,
    name: payload.firstStoreName.trim(),
    code: 'STR-01',
    baseCurrency: payload.baseCurrency,
    phone: payload.firstStorePhone.trim(),
    address: payload.firstStoreAddress.trim(),
    isActive: true,
  };

  const roleDocs: RoleDefinition[] = (Object.keys(BUILT_IN_ROLES) as Array<keyof typeof BUILT_IN_ROLES>).map(
    (roleKey) => {
      const roleDef = BUILT_IN_ROLES[roleKey];
      return {
        id: generateUuid(),
        orgId,
        createdBy: payload.uid,
        key: roleKey,
        nameAr: roleDef.nameAr,
        nameEn: roleDef.nameEn,
        permissions: roleDef.permissions,
        isSystem: true,
      };
    },
  );

  const branchList =
    payload.branches.length > 0
      ? payload.branches
      : [{ name: 'الفرع الرئيسي', address: payload.firstStoreAddress, phone: payload.firstStorePhone }];
  const preparedBranches = branchList.map((b, idx) => ({
    id: generateUuid(),
    name: b.name.trim(),
    code: `BR-0${idx + 1}`,
    address: b.address.trim(),
    phone: b.phone.trim(),
    isMain: idx === 0,
  }));

  const employeeDocs: EmployeeProfile[] = payload.initialEmployees
    .filter((emp) => emp.name.trim())
    .map((emp, idx) => {
      const roleKey = (emp.roleKey as keyof typeof BUILT_IN_ROLES) || 'cashier';
      const perms = BUILT_IN_ROLES[roleKey]?.permissions ?? BUILT_IN_ROLES.cashier.permissions;
      return {
        id: generateUuid(),
        orgId,
        createdBy: payload.uid,
        name: emp.name.trim(),
        email: emp.email.trim(),
        phone: emp.phone.trim(),
        employmentCode:
          emp.employmentCode && /^\d{6}$/.test(emp.employmentCode.trim())
            ? emp.employmentCode.trim()
            : generateEmploymentCode(idx),
        roleKey,
        permissions: perms,
        storeIds: [storeId],
        branchIds: preparedBranches.map((b) => b.id),
        ...(emp.pinHash && emp.pinSalt ? { pinHash: emp.pinHash, pinSalt: emp.pinSalt } : {}),
        failedPinAttempts: 0,
        lockedUntil: null,
        firstLoginVerified: false,
        isActive: true,
        maxDiscountPercent: roleKey === 'owner' ? 100 : 10,
      };
    });

  const paymentMethodDocs: PaymentMethodConfig[] = DEFAULT_PAYMENT_METHODS.map((pm) => ({
    id: `pm_${pm.type}`,
    orgId,
    createdBy: payload.uid,
    nameAr: pm.nameAr,
    nameEn: pm.nameEn,
    type: pm.type,
    isActive: payload.enabledPaymentTypes.includes(pm.type),
    requiresIntegration: Boolean(pm.requiresIntegration),
  }));

  const currencyDocs: CurrencyConfig[] = CURRENCY_CATALOG.filter((c) =>
    ['ILS', 'USD', 'JOD', payload.baseCurrency].includes(c.code),
  ).map((c) => ({
    id: `cur_${c.code}`,
    orgId,
    createdBy: payload.uid,
    code: c.code,
    nameAr: c.nameAr,
    symbol: c.symbol,
    rateToBase: c.code === payload.baseCurrency ? 1 : c.code === 'USD' ? 3.7 : c.code === 'JOD' ? 5.2 : 1,
    isBase: c.code === payload.baseCurrency,
    updatedAtIso: nowIso,
  }));

  const cashAccId = generateUuid();
  const bankAccId = generateUuid();

  const deviceDoc: DeviceRecord = {
    id: safeDeviceId,
    orgId,
    createdBy: payload.uid,
    name: 'جهاز الإدارة الرئيسي',
    deviceType: 'desktop',
    storeId,
    branchId: preparedBranches[0].id,
    isActive: true,
    revokedAt: null,
    lastSyncAt: nowIso,
    connectionStatus: 'online',
    pendingOpsCount: 0,
  };

  const auditDoc: AuditLogRecord = {
    id: generateUuid(),
    orgId,
    createdBy: payload.uid,
    actorUid: payload.uid,
    actorName: safeDisplayName,
    action: 'تأسيس المنشأة',
    entityType: 'organization',
    entityId: orgId,
    details: `تم إنشاء منشأة ${payload.orgName.trim()} وإعداد المتجر والفرع والمستودع الأساسي.`,
    timestampIso: nowIso,
  };

  const initialSettings: OrganizationSettingsBlob = {
    businessType: payload.businessType,
    ownerEmail: payload.email.trim().toLowerCase(),
    taxRate: safeTaxRate,
    setupCompleted: true,
    designConfig: DEFAULT_DESIGN_CONFIG,
    invoiceConfig: {
      ...DEFAULT_INVOICE_CONFIG,
      headerTitle: payload.orgName.trim(),
    },
    accountMeta: {
      [cashAccId]: { uiType: 'cash', balance: 0, storeId, currency: payload.baseCurrency },
      [bankAccId]: { uiType: 'bank', balance: 0, storeId, currency: payload.baseCurrency },
    },
    collections: {
      stores: [stripUndefined(storeDoc as unknown as Record<string, unknown>)],
      roles: roleDocs.map((r) => stripUndefined(r as unknown as Record<string, unknown>)),
      employees: employeeDocs.map((e) => stripUndefined(e as unknown as Record<string, unknown>)),
      payment_methods: paymentMethodDocs.map((pm) => stripUndefined(pm as unknown as Record<string, unknown>)),
      currencies: currencyDocs.map((c) => stripUndefined(c as unknown as Record<string, unknown>)),
      devices: [stripUndefined(deviceDoc as unknown as Record<string, unknown>)],
      audit_logs: [stripUndefined(auditDoc as unknown as Record<string, unknown>)],
    },
  };

  // 1. Insert Organization using ONLY real columns of `public.organizations`
  const orgInsertPayload = buildOrganizationInsertPayload({
    orgId,
    name: payload.orgName,
    baseCurrency: payload.baseCurrency,
    createdByUid: payload.uid,
    settings: initialSettings,
  });

  const { error: orgErr } = await client.from('organizations').insert(orgInsertPayload);
  if (orgErr) {
    throw new Error(`تعذر إنشاء المنشأة: ${orgErr.message}`);
  }

  try {
    // 2. Ensure Owner Membership in `public.members` (supports databases with or without an auto-member trigger)
    const { data: existingMember, error: memCheckErr } = await client
      .from('members')
      .select('id')
      .eq('org_id', orgId)
      .eq('user_id', payload.uid)
      .is('deleted_at', null)
      .maybeSingle();

    if (memCheckErr && memCheckErr.code !== 'PGRST116') {
      throw memCheckErr;
    }

    if (!existingMember) {
      const { error: memErr } = await client.from('members').insert({
        id: generateUuid(),
        org_id: orgId,
        user_id: payload.uid,
        role: 'owner',
        is_active: true,
      });
      if (memErr && memErr.code !== '23505') {
        throw memErr;
      }
    }

    // 3. Seed Branches in `public.branches`
    const { data: existingBranches } = await client
      .from('branches')
      .select('id, name, code')
      .eq('org_id', orgId)
      .is('deleted_at', null);

    const actualBranchIds: string[] = [];
    if (existingBranches && existingBranches.length > 0) {
      const firstExisting = existingBranches[0];
      actualBranchIds.push(firstExisting.id);
      await client
        .from('branches')
        .update({
          name: preparedBranches[0].name,
          code: preparedBranches[0].code,
          address: preparedBranches[0].address || null,
          is_active: true,
          updated_at: nowIso,
        })
        .eq('id', firstExisting.id)
        .eq('org_id', orgId);

      if (preparedBranches.length > 1) {
        const extraRows = preparedBranches.slice(1).map((b) => ({
          id: b.id,
          org_id: orgId,
          name: b.name,
          code: b.code,
          address: b.address || null,
          is_active: true,
        }));
        const { error: extraBranchErr } = await client.from('branches').insert(extraRows);
        if (extraBranchErr) throw extraBranchErr;
        actualBranchIds.push(...extraRows.map((r) => r.id));
      }
    } else {
      const branchRows = preparedBranches.map((b) => ({
        id: b.id,
        org_id: orgId,
        name: b.name,
        code: b.code,
        address: b.address || null,
        is_active: true,
      }));
      const { error: branchErr } = await client.from('branches').insert(branchRows);
      if (branchErr) throw branchErr;
      actualBranchIds.push(...branchRows.map((r) => r.id));
    }

    // 4. Seed Warehouses in `public.warehouses`
    const warehouseList =
      payload.warehouses.length > 0
        ? payload.warehouses
        : [{ name: 'المستودع الرئيسي', branchIndex: 0 }];

    const { data: existingWarehouses } = await client
      .from('warehouses')
      .select('id')
      .eq('org_id', orgId)
      .is('deleted_at', null);

    if (existingWarehouses && existingWarehouses.length > 0) {
      const firstWh = existingWarehouses[0];
      const targetBranchId = actualBranchIds[warehouseList[0].branchIndex] ?? actualBranchIds[0];
      await client
        .from('warehouses')
        .update({
          branch_id: targetBranchId,
          name: warehouseList[0].name.trim(),
          is_default: true,
          updated_at: nowIso,
        })
        .eq('id', firstWh.id)
        .eq('org_id', orgId);

      if (warehouseList.length > 1) {
        const extraWhRows = warehouseList.slice(1).map((w) => ({
          id: generateUuid(),
          org_id: orgId,
          branch_id: actualBranchIds[w.branchIndex] ?? actualBranchIds[0],
          name: w.name.trim(),
          is_default: false,
        }));
        const { error: extraWhErr } = await client.from('warehouses').insert(extraWhRows);
        if (extraWhErr) throw extraWhErr;
      }
    } else {
      const whRows = warehouseList.map((w, idx) => ({
        id: generateUuid(),
        org_id: orgId,
        branch_id: actualBranchIds[w.branchIndex] ?? actualBranchIds[0],
        name: w.name.trim(),
        is_default: idx === 0,
      }));
      const { error: whErr } = await client.from('warehouses').insert(whRows);
      if (whErr) throw whErr;
    }

    // 5. Seed Default Cash & Bank Asset Accounts in `public.accounts`
    const { data: existingAccounts } = await client
      .from('accounts')
      .select('id, code, name')
      .eq('org_id', orgId)
      .is('deleted_at', null);

    const existingCodes = new Set((existingAccounts || []).map((a) => String(a.code || '')));
    const accountsToInsert: Array<{
      id: string;
      org_id: string;
      code: string;
      name: string;
      type: 'asset';
      is_active: boolean;
    }> = [];
    if (!existingCodes.has('1010')) {
      accountsToInsert.push({
        id: cashAccId,
        org_id: orgId,
        code: '1010',
        name: 'الصندوق النقدي الرئيسي',
        type: 'asset',
        is_active: true,
      });
    }
    if (!existingCodes.has('1020')) {
      accountsToInsert.push({
        id: bankAccId,
        org_id: orgId,
        code: '1020',
        name: 'الحساب البنكي الرئيسي',
        type: 'asset',
        is_active: true,
      });
    }
    if (accountsToInsert.length > 0) {
      const { error: accErr } = await client.from('accounts').insert(accountsToInsert);
      if (accErr && accErr.code !== '23505') {
        throw accErr;
      }
    }

    // 6. Keep profile name synced
    await client
      .from('profiles')
      .upsert(
        { id: payload.uid, full_name: safeDisplayName, updated_at: nowIso },
        { onConflict: 'id' },
      )
      .then(() => undefined, () => undefined);

    return orgId;
  } catch (error) {
    await client.from('organizations').delete().eq('id', orgId);
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message: unknown }).message)
          : 'تعذر إكمال إنشاء المنشأة.';
    throw new Error(`تعذر إنشاء المنشأة: ${msg}`);
  }
}

const SETTINGS_COLLECTION_NAMES = new Set([
  'stores',
  'roles',
  'employees',
  'devices',
  'product_variants',
  'barcodes',
  'stock_counts',
  'stock_transfers',
  'returns',
  'payment_methods',
  'currencies',
  'cash_sessions',
  'notifications',
  'audit_logs',
]);

async function fetchOrganizationSettingsRaw(orgId: string): Promise<OrganizationSettingsBlob> {
  const client = requireClient();
  const { data, error } = await client
    .from('organizations')
    .select('settings')
    .eq('id', orgId)
    .maybeSingle();
  if (error) {
    throw new Error(`تعذر قراءة إعدادات المنشأة: ${error.message}`);
  }
  return normalizeSettingsBlob(data?.settings);
}

function mapStockReasonToDb(
  movementType: StockMovementType | string | undefined,
): 'opening' | 'purchase' | 'purchase_return' | 'sale' | 'sale_return' | 'adjustment' | 'transfer_in' | 'transfer_out' {
  switch (movementType) {
    case 'purchase_receive':
    case 'purchase':
      return 'purchase';
    case 'purchase_return':
      return 'purchase_return';
    case 'sale':
      return 'sale';
    case 'return':
    case 'sale_return':
      return 'sale_return';
    case 'transfer_in':
      return 'transfer_in';
    case 'transfer_out':
      return 'transfer_out';
    case 'opening':
      return 'opening';
    default:
      return 'adjustment';
  }
}

function mapDbReasonToMovementType(reason: string | undefined): StockMovementType {
  switch (reason) {
    case 'purchase':
      return 'purchase_receive';
    case 'sale':
      return 'sale';
    case 'sale_return':
    case 'purchase_return':
      return 'return';
    case 'transfer_in':
      return 'transfer_in';
    case 'transfer_out':
      return 'transfer_out';
    default:
      return 'manual_adjustment';
  }
}

function mapPaymentMethodToDb(methodType: string | undefined): 'cash' | 'card' | 'transfer' | 'credit' {
  switch (methodType) {
    case 'cash':
      return 'cash';
    case 'card':
      return 'card';
    case 'credit':
      return 'credit';
    default:
      return 'transfer';
  }
}

function mapSaleStatusToDb(status: string | undefined): 'completed' | 'refunded' | 'void' {
  switch (status) {
    case 'returned':
    case 'partial_return':
    case 'refunded':
      return 'refunded';
    case 'voided':
    case 'void':
      return 'void';
    default:
      return 'completed';
  }
}

function mapMemberRoleToPermissions(role: string | undefined) {
  switch (role) {
    case 'owner':
      return BUILT_IN_ROLES.owner.permissions;
    case 'manager':
      return BUILT_IN_ROLES.branch_supervisor.permissions;
    case 'accountant':
      return BUILT_IN_ROLES.accountant.permissions;
    default:
      return BUILT_IN_ROLES.cashier.permissions;
  }
}

export async function fetchOrgCollection<T>(orgId: string, subcollection: string, maxRows = 300): Promise<T[]> {
  if (SETTINGS_COLLECTION_NAMES.has(subcollection)) {
    const settings = await fetchOrganizationSettingsRaw(orgId);
    const list = settings.collections?.[subcollection];
    return Array.isArray(list) ? (list as unknown as T[]) : [];
  }

  const client = requireClient();
  const { data, error } = await client
    .from(subcollection)
    .select('*')
    .eq('org_id', orgId)
    .limit(maxRows);

  if (error) {
    throw new Error(`تعذر جلب ${subcollection}: ${error.message}`);
  }
  return (data || []) as unknown as T[];
}

export async function fetchOrganizationBundle(orgId: string, uid: string) {
  const client = requireClient();
  const empSession = getStoredEmployeeSession();

  if (empSession && empSession.orgId === orgId && empSession.sessionToken) {
    const { data: rpcBundle, error: rpcErr } = await client.rpc('get_employee_workspace_bundle', {
      p_session_token: empSession.sessionToken,
    });
    if (rpcErr) {
      throw new Error(rpcErr.message || 'تعذر تحميل بيانات المنشأة للموظف.');
    }
    const b = rpcBundle as Record<string, unknown>;
    const orgRow = b.organization as Record<string, unknown> | null;
    if (!orgRow) throw new Error('المنشأة غير موجودة.');
    const emp = b.employee as EmployeeProfile;
    return mapRelationalBundle({
      orgId,
      uid,
      orgRow,
      memRow: null,
      employeeOverride: emp,
      branchesRows: (b.branches as Array<Record<string, unknown>>) || [],
      warehousesRows: (b.warehouses as Array<Record<string, unknown>>) || [],
      categoriesRows: (b.categories as Array<Record<string, unknown>>) || [],
      productsRows: (b.products as Array<Record<string, unknown>>) || [],
      stockLevelsRows: (b.stock_levels as Array<Record<string, unknown>>) || [],
      stockMovementsRows: (b.stock_movements as Array<Record<string, unknown>>) || [],
      suppliersRows: (b.suppliers as Array<Record<string, unknown>>) || [],
      customersRows: (b.customers as Array<Record<string, unknown>>) || [],
      purchasesRows: (b.purchases as Array<Record<string, unknown>>) || [],
      purchaseItemsRows: (b.purchase_items as Array<Record<string, unknown>>) || [],
      salesRows: (b.sales as Array<Record<string, unknown>>) || [],
      saleItemsRows: (b.sale_items as Array<Record<string, unknown>>) || [],
      paymentsRows: (b.payments as Array<Record<string, unknown>>) || [],
      expensesRows: (b.expenses as Array<Record<string, unknown>>) || [],
      accountsRows: (b.accounts as Array<Record<string, unknown>>) || [],
    });
  }

  const { data: orgRow, error: orgErr } = await client
    .from('organizations')
    .select('id, name, base_currency, settings, created_by, created_at, updated_at, deleted_at')
    .eq('id', orgId)
    .is('deleted_at', null)
    .maybeSingle();
  if (orgErr) throw new Error(`تعذر جلب المنشأة: ${orgErr.message}`);
  if (!orgRow) throw new Error('المنشأة غير موجودة أو تم حذفها.');

  const [
    memRes,
    branchesRes,
    warehousesRes,
    categoriesRes,
    productsRes,
    stockLevelsRes,
    stockMovementsRes,
    suppliersRes,
    customersRes,
    purchasesRes,
    purchaseItemsRes,
    salesRes,
    saleItemsRes,
    paymentsRes,
    expensesRes,
    accountsRes,
  ] = await Promise.all([
    client
      .from('members')
      .select('id, org_id, user_id, branch_id, role, is_active, created_at, updated_at')
      .eq('org_id', orgId)
      .eq('user_id', uid)
      .is('deleted_at', null)
      .maybeSingle(),
    client
      .from('branches')
      .select('id, org_id, name, code, address, is_active, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(200),
    client
      .from('warehouses')
      .select('id, org_id, branch_id, name, is_default, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(200),
    client
      .from('categories')
      .select('id, org_id, name, parent_id, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(300),
    client
      .from('products')
      .select('id, org_id, category_id, name, sku, barcode, unit, cost_price, sale_price, track_stock, reorder_level, is_active, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(500),
    client
      .from('stock_levels')
      .select('org_id, warehouse_id, product_id, qty, updated_at')
      .eq('org_id', orgId)
      .limit(1000),
    client
      .from('stock_movements')
      .select('id, org_id, warehouse_id, product_id, qty_delta, reason, ref_type, ref_id, note, created_by, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(500),
    client
      .from('suppliers')
      .select('id, org_id, name, phone, email, address, note, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(300),
    client
      .from('customers')
      .select('id, org_id, name, phone, email, address, note, credit_limit, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(500),
    client
      .from('purchases')
      .select('id, org_id, warehouse_id, supplier_id, number, total, currency, exchange_rate, note, purchased_at, created_by, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('purchased_at', { ascending: false })
      .limit(300),
    client
      .from('purchase_items')
      .select('id, org_id, purchase_id, product_id, qty, unit_cost')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(1000),
    client
      .from('sales')
      .select('id, org_id, branch_id, warehouse_id, customer_id, cashier_id, status, subtotal, discount, tax, total, paid, currency, exchange_rate, note, sold_at, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('sold_at', { ascending: false })
      .limit(500),
    client
      .from('sale_items')
      .select('id, org_id, sale_id, product_id, qty, unit_price, discount')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(1500),
    client
      .from('payments')
      .select('id, org_id, sale_id, customer_id, amount, currency, exchange_rate, method, note, paid_at, created_by, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('paid_at', { ascending: false })
      .limit(500),
    client
      .from('expenses')
      .select('id, org_id, branch_id, category, amount, currency, exchange_rate, note, paid_at, created_by, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('paid_at', { ascending: false })
      .limit(300),
    client
      .from('accounts')
      .select('id, org_id, code, name, type, parent_id, is_active, created_at, updated_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .limit(200),
  ]);

  return mapRelationalBundle({
    orgId,
    uid,
    orgRow: orgRow as unknown as Record<string, unknown>,
    memRow: (memRes.data as Record<string, unknown> | null) || null,
    branchesRows: (branchesRes.data as Array<Record<string, unknown>>) || [],
    warehousesRows: (warehousesRes.data as Array<Record<string, unknown>>) || [],
    categoriesRows: (categoriesRes.data as Array<Record<string, unknown>>) || [],
    productsRows: (productsRes.data as Array<Record<string, unknown>>) || [],
    stockLevelsRows: (stockLevelsRes.data as Array<Record<string, unknown>>) || [],
    stockMovementsRows: (stockMovementsRes.data as Array<Record<string, unknown>>) || [],
    suppliersRows: (suppliersRes.data as Array<Record<string, unknown>>) || [],
    customersRows: (customersRes.data as Array<Record<string, unknown>>) || [],
    purchasesRows: (purchasesRes.data as Array<Record<string, unknown>>) || [],
    purchaseItemsRows: (purchaseItemsRes.data as Array<Record<string, unknown>>) || [],
    salesRows: (salesRes.data as Array<Record<string, unknown>>) || [],
    saleItemsRows: (saleItemsRes.data as Array<Record<string, unknown>>) || [],
    paymentsRows: (paymentsRes.data as Array<Record<string, unknown>>) || [],
    expensesRows: (expensesRes.data as Array<Record<string, unknown>>) || [],
    accountsRows: (accountsRes.data as Array<Record<string, unknown>>) || [],
  });
}

function mapRelationalBundle(params: {
  orgId: string;
  uid: string;
  orgRow: Record<string, unknown>;
  memRow: Record<string, unknown> | null;
  employeeOverride?: EmployeeProfile;
  branchesRows: Array<Record<string, unknown>>;
  warehousesRows: Array<Record<string, unknown>>;
  categoriesRows: Array<Record<string, unknown>>;
  productsRows: Array<Record<string, unknown>>;
  stockLevelsRows: Array<Record<string, unknown>>;
  stockMovementsRows: Array<Record<string, unknown>>;
  suppliersRows: Array<Record<string, unknown>>;
  customersRows: Array<Record<string, unknown>>;
  purchasesRows: Array<Record<string, unknown>>;
  purchaseItemsRows: Array<Record<string, unknown>>;
  salesRows: Array<Record<string, unknown>>;
  saleItemsRows: Array<Record<string, unknown>>;
  paymentsRows: Array<Record<string, unknown>>;
  expensesRows: Array<Record<string, unknown>>;
  accountsRows: Array<Record<string, unknown>>;
}) {
  const { orgId, uid, orgRow, memRow, employeeOverride } = params;
  const settings = normalizeSettingsBlob(orgRow.settings);
  const organization = mapOrganizationRow(orgRow);
  const branchesRes = { data: params.branchesRows as Array<any> };
  const warehousesRes = { data: params.warehousesRows as Array<any> };
  const categoriesRes = { data: params.categoriesRows as Array<any> };
  const productsRes = { data: params.productsRows as Array<any> };
  const stockLevelsRes = { data: params.stockLevelsRows as Array<any> };
  const stockMovementsRes = { data: params.stockMovementsRows as Array<any> };
  const suppliersRes = { data: params.suppliersRows as Array<any> };
  const customersRes = { data: params.customersRows as Array<any> };
  const purchasesRes = { data: params.purchasesRows as Array<any> };
  const purchaseItemsRes = { data: params.purchaseItemsRows as Array<any> };
  const salesRes = { data: params.salesRows as Array<any> };
  const saleItemsRes = { data: params.saleItemsRows as Array<any> };
  const paymentsRes = { data: params.paymentsRows as Array<any> };
  const expensesRes = { data: params.expensesRows as Array<any> };
  const accountsRes = { data: params.accountsRows as Array<any> };

  const savedCollections = settings.collections || {};
  const stores: Store[] = Array.isArray(savedCollections.stores) && savedCollections.stores.length > 0
    ? (savedCollections.stores as unknown as Store[])
    : [
        {
          id: orgId,
          orgId,
          createdBy: organization.ownerId,
          name: organization.name,
          code: 'STR-01',
          baseCurrency: organization.baseCurrency,
          phone: '',
          address: '',
          isActive: true,
        },
      ];
  const defaultStoreId = stores[0]?.id || orgId;

  const branches: Branch[] = (branchesRes.data || []).map((b, idx) => ({
    id: b.id,
    orgId: b.org_id,
    createdBy: organization.ownerId,
    storeId: defaultStoreId,
    name: b.name,
    code: b.code || `BR-0${idx + 1}`,
    phone: '',
    address: b.address || '',
    isMain: idx === 0,
    isActive: b.is_active !== false,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  }));
  const defaultBranchId = branches[0]?.id || '';

  const warehouses: Warehouse[] = (warehousesRes.data || []).map((w, idx) => ({
    id: w.id,
    orgId: w.org_id,
    createdBy: organization.ownerId,
    storeId: defaultStoreId,
    branchId: w.branch_id || defaultBranchId,
    name: w.name,
    code: `WH-0${idx + 1}`,
    isDefault: Boolean(w.is_default),
    isActive: true,
    createdAt: w.created_at,
    updatedAt: w.updated_at,
  }));
  const warehouseToBranch = new Map(warehouses.map((w) => [w.id, w.branchId]));

  const categories: Category[] = (categoriesRes.data || []).map((c) => ({
    id: c.id,
    orgId: c.org_id,
    createdBy: organization.ownerId,
    name: c.name,
    parentId: c.parent_id || undefined,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));

  const productMeta = settings.productMeta || {};
  const products: Product[] = (productsRes.data || []).map((p) => {
    const meta = productMeta[p.id] || {};
    return {
      id: p.id,
      orgId: p.org_id,
      createdBy: organization.ownerId,
      storeId: meta.storeId || defaultStoreId,
      name: p.name,
      description: meta.description || '',
      sku: p.sku || '',
      barcode: p.barcode || '',
      barcodeType: meta.barcodeType || 'EAN13',
      categoryId: p.category_id || '',
      brand: meta.brand || '',
      purchaseCost: Number(p.cost_price || 0),
      retailPrice: Number(p.sale_price || 0),
      wholesalePrice: Number(meta.wholesalePrice ?? p.sale_price ?? 0),
      taxRate: Number(meta.taxRate ?? organization.taxRate ?? 0),
      supplierId: meta.supplierId || '',
      minStock: Number(p.reorder_level || 0),
      unit: p.unit || 'قطعة',
      imageUrl: meta.imageUrl,
      isActive: p.is_active !== false,
      hasVariants: Boolean(meta.hasVariants),
      expiryDate: meta.expiryDate,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const stockLevels: StockLevel[] = (stockLevelsRes.data || []).map((sl) => ({
    id: `${sl.warehouse_id}__${sl.product_id}`,
    orgId: sl.org_id,
    createdBy: organization.ownerId,
    storeId: defaultStoreId,
    branchId: warehouseToBranch.get(sl.warehouse_id) || defaultBranchId,
    warehouseId: sl.warehouse_id,
    productId: sl.product_id,
    quantity: Number(sl.qty || 0),
    reservedQuantity: 0,
    updatedAt: sl.updated_at,
  }));

  const stockMovements: StockMovement[] = (stockMovementsRes.data || []).map((sm) => ({
    id: sm.id,
    orgId: sm.org_id,
    createdBy: sm.created_by || organization.ownerId,
    storeId: defaultStoreId,
    branchId: warehouseToBranch.get(sm.warehouse_id) || defaultBranchId,
    warehouseId: sm.warehouse_id,
    productId: sm.product_id,
    productName: productMap.get(sm.product_id)?.name || '',
    quantityDelta: Number(sm.qty_delta || 0),
    previousQty: 0,
    newQty: 0,
    movementType: mapDbReasonToMovementType(sm.reason),
    employeeId: sm.created_by || organization.ownerId,
    employeeName: '',
    referenceId: sm.ref_id || undefined,
    reason: sm.note || sm.reason || '',
    occurredAt: sm.created_at || new Date().toISOString(),
    createdAt: sm.created_at,
  }));

  const suppliers: Supplier[] = (suppliersRes.data || []).map((s) => ({
    id: s.id,
    orgId: s.org_id,
    createdBy: organization.ownerId,
    name: s.name,
    contactName: s.name,
    phone: s.phone || '',
    address: s.address || '',
    notes: s.note || '',
    balance: 0,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  }));
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));

  const customers: Customer[] = (customersRes.data || []).map((c) => ({
    id: c.id,
    orgId: c.org_id,
    createdBy: organization.ownerId,
    name: c.name,
    phone: c.phone || '',
    address: c.address || '',
    notes: c.note || '',
    debtBalance: 0,
    creditLimit: Number(c.credit_limit || 0),
    loyaltyPoints: 0,
    totalPurchases: 0,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const purchaseItemsByPurchase = new Map<string, Purchase['items']>();
  for (const pi of purchaseItemsRes.data || []) {
    const arr = purchaseItemsByPurchase.get(pi.purchase_id) || [];
    const prod = productMap.get(pi.product_id);
    const qty = Number(pi.qty || 0);
    const unitCost = Number(pi.unit_cost || 0);
    arr.push({
      productId: pi.product_id,
      productName: prod?.name || '',
      orderedQty: qty,
      receivedQty: qty,
      unitCost,
      lineTotal: qty * unitCost,
    });
    purchaseItemsByPurchase.set(pi.purchase_id, arr);
  }

  const purchases: Purchase[] = (purchasesRes.data || []).map((p) => {
    const whBranch = warehouseToBranch.get(p.warehouse_id) || defaultBranchId;
    const total = Number(p.total || 0);
    return {
      id: p.id,
      orgId: p.org_id,
      createdBy: p.created_by || organization.ownerId,
      invoiceNumber: p.number || p.id.slice(0, 8),
      storeId: defaultStoreId,
      branchId: whBranch,
      warehouseId: p.warehouse_id,
      supplierId: p.supplier_id || '',
      supplierName: supplierMap.get(p.supplier_id)?.name || '',
      status: 'received',
      currency: p.currency || organization.baseCurrency,
      exchangeRate: Number(p.exchange_rate || 1),
      baseCurrency: organization.baseCurrency,
      subtotal: total,
      totalBase: total * Number(p.exchange_rate || 1),
      paidAmount: total,
      remainingDebt: 0,
      items: purchaseItemsByPurchase.get(p.id) || [],
      notes: p.note || '',
      purchasedAt: p.purchased_at || p.created_at,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  });

  const saleItemsBySale = new Map<string, Sale['items']>();
  for (const si of saleItemsRes.data || []) {
    const arr = saleItemsBySale.get(si.sale_id) || [];
    const prod = productMap.get(si.product_id);
    const qty = Number(si.qty || 0);
    const unitPrice = Number(si.unit_price || 0);
    const discountAmount = Number(si.discount || 0);
    arr.push({
      productId: si.product_id,
      productName: prod?.name || '',
      sku: prod?.sku || '',
      quantity: qty,
      unitPrice,
      unitCost: prod?.purchaseCost || 0,
      discountAmount,
      taxAmount: 0,
      lineTotal: qty * unitPrice - discountAmount,
    });
    saleItemsBySale.set(si.sale_id, arr);
  }

  const sales: Sale[] = (salesRes.data || []).map((s) => {
    const items = saleItemsBySale.get(s.id) || [];
    const totalAmount = Number(s.total || 0);
    const paidAmount = Number(s.paid || 0);
    const rate = Number(s.exchange_rate || 1);
    const cogsBase = items.reduce((sum, item) => sum + item.unitCost * item.quantity, 0);
    return {
      id: s.id,
      orgId: s.org_id,
      createdBy: s.cashier_id || organization.ownerId,
      invoiceNumber: `INV-${s.id.slice(0, 8).toUpperCase()}`,
      idempotencyKey: s.id,
      storeId: defaultStoreId,
      branchId: s.branch_id || defaultBranchId,
      warehouseId: s.warehouse_id || warehouses[0]?.id || '',
      deviceId: 'web',
      employeeId: s.cashier_id || organization.ownerId,
      employeeName: '',
      customerId: s.customer_id || undefined,
      customerName: s.customer_id ? customerMap.get(s.customer_id)?.name : undefined,
      pricingMode: 'retail',
      currency: s.currency || organization.baseCurrency,
      exchangeRate: rate,
      baseCurrency: organization.baseCurrency,
      subtotal: Number(s.subtotal || totalAmount),
      discountTotal: Number(s.discount || 0),
      taxTotal: Number(s.tax || 0),
      totalAmount,
      totalBase: totalAmount * rate,
      cogsBase,
      paidAmount,
      debtAmount: Math.max(0, totalAmount - paidAmount),
      payments: [],
      items,
      status: s.status === 'refunded' ? 'returned' : s.status === 'void' ? 'voided' : 'completed',
      syncStatus: 'synced',
      soldAt: s.sold_at || s.created_at,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    };
  });

  const accountMeta = settings.accountMeta || {};
  const accounts: FinancialAccount[] = (accountsRes.data || []).map((a) => {
    const meta = accountMeta[a.id] || {};
    const inferredUiType: 'cash' | 'bank' =
      meta.uiType ||
      (String(a.code || '') === '1020' || String(a.name || '').includes('بنك') || String(a.name || '').includes('محفظ')
        ? 'bank'
        : 'cash');
    return {
      id: a.id,
      orgId: a.org_id,
      createdBy: organization.ownerId,
      name: a.name,
      type: inferredUiType,
      storeId: meta.storeId || defaultStoreId,
      currency: meta.currency || organization.baseCurrency,
      balance: Number(meta.balance || 0),
      reconciledBalance: meta.reconciledBalance,
      lastReconciledAt: meta.lastReconciledAt,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    };
  });

  const defaultBankOrCashAccId = accounts[0]?.id || '';
  const payments: PaymentRecord[] = (paymentsRes.data || []).map((p) => {
    const amount = Number(p.amount || 0);
    const rate = Number(p.exchange_rate || 1);
    const mappedType =
      p.method === 'card'
        ? 'card'
        : p.method === 'transfer'
          ? 'bank_transfer'
          : p.method === 'credit'
            ? 'credit'
            : 'cash';
    return {
      id: p.id,
      orgId: p.org_id,
      createdBy: p.created_by || organization.ownerId,
      direction: p.sale_id ? 'sale_payment' : 'customer_receipt',
      partyId: p.customer_id || undefined,
      partyName: p.customer_id ? customerMap.get(p.customer_id)?.name : undefined,
      referenceId: p.sale_id || undefined,
      storeId: defaultStoreId,
      branchId: defaultBranchId,
      accountId: defaultBankOrCashAccId,
      methodType: mappedType,
      methodName: p.method || 'cash',
      currency: p.currency || organization.baseCurrency,
      exchangeRate: rate,
      baseCurrency: organization.baseCurrency,
      amount,
      amountBase: amount * rate,
      employeeId: p.created_by || organization.ownerId,
      employeeName: '',
      notes: p.note || '',
      paidAt: p.paid_at || p.created_at,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  });

  const expenses: ExpenseRecord[] = (expensesRes.data || []).map((e) => {
    const amount = Number(e.amount || 0);
    const rate = Number(e.exchange_rate || 1);
    return {
      id: e.id,
      orgId: e.org_id,
      createdBy: e.created_by || organization.ownerId,
      category: (e.category as ExpenseRecord['category']) || 'other',
      title: e.note || e.category || 'مصروف',
      storeId: defaultStoreId,
      branchId: e.branch_id || defaultBranchId,
      accountId: defaultBankOrCashAccId,
      currency: e.currency || organization.baseCurrency,
      exchangeRate: rate,
      baseCurrency: organization.baseCurrency,
      amount,
      amountBase: amount * rate,
      receiptNote: e.note || '',
      employeeId: e.created_by || organization.ownerId,
      employeeName: '',
      spentAt: e.paid_at || e.created_at,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    };
  });

  const resolvedRole = (memRow?.role as string | undefined) || (organization.ownerId === uid ? 'owner' : 'cashier');
  const currentMember: OrganizationMember | null = employeeOverride
    ? {
        uid: employeeOverride.id,
        email: employeeOverride.email,
        displayName: employeeOverride.name,
        roleKey: employeeOverride.roleKey,
        permissions: employeeOverride.permissions,
        storeIds: employeeOverride.storeIds,
        branchIds: employeeOverride.branchIds,
        isActive: employeeOverride.isActive,
      }
    : memRow || organization.ownerId === uid
      ? {
          uid,
          email: settings.ownerEmail || '',
          displayName: 'المالك',
          roleKey: resolvedRole,
          permissions: mapMemberRoleToPermissions(resolvedRole),
          storeIds: stores.map((s) => s.id),
          branchIds: memRow?.branch_id ? [String(memRow.branch_id)] : branches.map((b) => b.id),
          isActive: memRow ? Boolean(memRow.is_active) : true,
          createdAt: memRow?.created_at,
          updatedAt: memRow?.updated_at,
        }
      : null;

  const roles: RoleDefinition[] =
    Array.isArray(savedCollections.roles) && savedCollections.roles.length > 0
      ? (savedCollections.roles as unknown as RoleDefinition[])
      : (Object.keys(BUILT_IN_ROLES) as Array<keyof typeof BUILT_IN_ROLES>).map((roleKey) => ({
          id: `role_${roleKey}`,
          orgId,
          createdBy: organization.ownerId,
          key: roleKey,
          nameAr: BUILT_IN_ROLES[roleKey].nameAr,
          nameEn: BUILT_IN_ROLES[roleKey].nameEn,
          permissions: BUILT_IN_ROLES[roleKey].permissions,
          isSystem: true,
        }));

  const paymentMethods: PaymentMethodConfig[] =
    Array.isArray(savedCollections.payment_methods) && savedCollections.payment_methods.length > 0
      ? (savedCollections.payment_methods as unknown as PaymentMethodConfig[])
      : DEFAULT_PAYMENT_METHODS.map((pm) => ({
          id: `pm_${pm.type}`,
          orgId,
          createdBy: organization.ownerId,
          nameAr: pm.nameAr,
          nameEn: pm.nameEn,
          type: pm.type,
          isActive: ['cash', 'card', 'bank_transfer', 'credit'].includes(pm.type),
          requiresIntegration: Boolean(pm.requiresIntegration),
        }));

  const currencies: CurrencyConfig[] =
    Array.isArray(savedCollections.currencies) && savedCollections.currencies.length > 0
      ? (savedCollections.currencies as unknown as CurrencyConfig[])
      : CURRENCY_CATALOG.filter((c) => ['ILS', 'USD', 'JOD', organization.baseCurrency].includes(c.code)).map(
          (c) => ({
            id: `cur_${c.code}`,
            orgId,
            createdBy: organization.ownerId,
            code: c.code,
            nameAr: c.nameAr,
            symbol: c.symbol,
            rateToBase:
              c.code === organization.baseCurrency ? 1 : c.code === 'USD' ? 3.7 : c.code === 'JOD' ? 5.2 : 1,
            isBase: c.code === organization.baseCurrency,
            updatedAtIso: new Date().toISOString(),
          }),
        );

  return {
    organization,
    currentMember,
    stores,
    branches,
    warehouses,
    roles,
    employees: (savedCollections.employees as unknown as EmployeeProfile[]) || [],
    devices: (savedCollections.devices as unknown as DeviceRecord[]) || [],
    categories,
    products,
    variants: (savedCollections.product_variants as unknown as ProductVariant[]) || [],
    barcodes: (savedCollections.barcodes as unknown as BarcodeRecord[]) || [],
    stockLevels,
    stockMovements,
    stockCounts: (savedCollections.stock_counts as unknown as StockCount[]) || [],
    stockTransfers: (savedCollections.stock_transfers as unknown as StockTransfer[]) || [],
    suppliers,
    customers,
    purchases,
    sales,
    returns: (savedCollections.returns as unknown as ReturnRecord[]) || [],
    payments,
    paymentMethods,
    expenses,
    accounts,
    currencies,
    cashSessions: (savedCollections.cash_sessions as unknown as CashSession[]) || [],
    notifications: (savedCollections.notifications as unknown as NotificationItem[]) || [],
    auditLogs: (savedCollections.audit_logs as unknown as AuditLogRecord[]) || [],
  };
}

export async function saveOrgDoc<T extends { id: string; orgId: string; createdBy: string }>(
  orgId: string,
  subcollection: string,
  data: T,
  isNew: boolean,
): Promise<void> {
  await commitAtomicBatchWrites(orgId, [
    {
      subcollection,
      id: data.id,
      data: stripUndefined(data as unknown as Record<string, unknown>),
      isNew,
    },
  ]);
}

export async function deleteOrgDoc(orgId: string, subcollection: string, docId: string): Promise<void> {
  const client = requireClient();

  if (SETTINGS_COLLECTION_NAMES.has(subcollection)) {
    const settings = await fetchOrganizationSettingsRaw(orgId);
    const collections = { ...(settings.collections || {}) };
    const existing = Array.isArray(collections[subcollection]) ? collections[subcollection] : [];
    collections[subcollection] = existing.filter((row) => row.id !== docId);
    const { error } = await client
      .from('organizations')
      .update({
        settings: { ...settings, collections },
        updated_at: new Date().toISOString(),
      })
      .eq('id', orgId);
    if (error) throw new Error(`تعذر حذف السجل: ${error.message}`);
    return;
  }

  if (subcollection === 'stock_levels') {
    const [warehouseId, productId] = docId.split('__');
    if (isUuid(warehouseId) && isUuid(productId)) {
      const { error } = await client
        .from('stock_levels')
        .delete()
        .eq('org_id', orgId)
        .eq('warehouse_id', warehouseId)
        .eq('product_id', productId);
      if (error) throw new Error(`تعذر حذف السجل: ${error.message}`);
    }
    return;
  }

  if (subcollection === 'stock_movements') {
    const { error } = await client.from('stock_movements').delete().eq('org_id', orgId).eq('id', docId);
    if (error) throw new Error(`تعذر حذف السجل: ${error.message}`);
    return;
  }

  const { error } = await client
    .from(subcollection)
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', docId);
  if (error) {
    throw new Error(`تعذر حذف السجل: ${error.message}`);
  }
}

export async function updateOrganizationSettings(
  orgId: string,
  updates: Partial<
    Pick<Organization, 'name' | 'businessType' | 'baseCurrency' | 'taxRate' | 'invoiceConfig' | 'designConfig'>
  >,
): Promise<void> {
  const client = requireClient();
  const existingSettings = await fetchOrganizationSettingsRaw(orgId);
  const mapped = buildOrganizationSettingsUpdatePayload(existingSettings, updates);

  const { error } = await client.from('organizations').update(mapped).eq('id', orgId);
  if (error) {
    throw new Error(`تعذر تحديث إعدادات المنشأة: ${error.message}`);
  }
}

export async function commitAtomicBatchWrites(
  orgId: string,
  operations: Array<{
    subcollection: string;
    id: string;
    data: Record<string, unknown>;
    isNew: boolean;
  }>,
): Promise<void> {
  const client = requireClient();
  if (operations.length === 0) return;

  const settingsOps: typeof operations = [];
  const accountMetaUpdates: Record<string, Record<string, unknown>> = {};
  const productMetaUpdates: Record<string, Record<string, unknown>> = {};

  for (const op of operations) {
    const d = stripUndefined(op.data);
    if (SETTINGS_COLLECTION_NAMES.has(op.subcollection)) {
      settingsOps.push({ ...op, data: d });
      continue;
    }

    const rowId = isUuid(op.id) ? op.id : generateUuid();

    switch (op.subcollection) {
      case 'branches': {
        const payload = {
          id: rowId,
          org_id: orgId,
          name: String(d.name || ''),
          code: d.code ? String(d.code) : null,
          address: d.address ? String(d.address) : null,
          is_active: d.isActive !== false,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('branches').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ الفرع في Supabase: ${error.message}`);
        break;
      }
      case 'warehouses': {
        const payload = {
          id: rowId,
          org_id: orgId,
          branch_id: toNullableUuid(d.branchId),
          name: String(d.name || ''),
          is_default: Boolean(d.isDefault),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('warehouses').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ المستودع في Supabase: ${error.message}`);
        break;
      }
      case 'categories': {
        const payload = {
          id: rowId,
          org_id: orgId,
          name: String(d.name || ''),
          parent_id: toNullableUuid(d.parentId),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('categories').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ التصنيف في Supabase: ${error.message}`);
        break;
      }
      case 'products': {
        const payload = {
          id: rowId,
          org_id: orgId,
          category_id: toNullableUuid(d.categoryId),
          name: String(d.name || ''),
          sku: d.sku ? String(d.sku) : null,
          barcode: d.barcode ? String(d.barcode) : null,
          unit: String(d.unit || 'قطعة'),
          cost_price: Number(d.purchaseCost || 0),
          sale_price: Number(d.retailPrice || 0),
          track_stock: true,
          reorder_level: Number(d.minStock || 0),
          is_active: d.isActive !== false,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('products').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ المنتج في Supabase: ${error.message}`);
        productMetaUpdates[rowId] = stripUndefined({
          storeId: d.storeId,
          description: d.description,
          barcodeType: d.barcodeType,
          brand: d.brand,
          wholesalePrice: d.wholesalePrice,
          taxRate: d.taxRate,
          supplierId: d.supplierId,
          imageUrl: d.imageUrl,
          hasVariants: d.hasVariants,
          expiryDate: d.expiryDate,
        });
        break;
      }
      case 'stock_levels': {
        const warehouseId = toNullableUuid(d.warehouseId);
        const productId = toNullableUuid(d.productId);
        if (warehouseId && productId) {
          const qty = Number(d.quantity || 0);
          const { error } = await client.from('stock_levels').upsert(
            {
              org_id: orgId,
              warehouse_id: warehouseId,
              product_id: productId,
              qty,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'org_id,warehouse_id,product_id' },
          );
          if (error) throw new Error(`فشل تحديث مستوى المخزون في Supabase: ${error.message}`);
        }
        break;
      }
      case 'stock_movements': {
        const warehouseId = toNullableUuid(d.warehouseId);
        const productId = toNullableUuid(d.productId);
        if (warehouseId && productId) {
          const { error } = await client.from('stock_movements').upsert(
            {
              id: rowId,
              org_id: orgId,
              warehouse_id: warehouseId,
              product_id: productId,
              qty_delta: Number(d.quantityDelta || 0),
              reason: mapStockReasonToDb(String(d.movementType || 'adjustment')),
              ref_type: d.movementType ? String(d.movementType) : null,
              ref_id: toNullableUuid(d.referenceId),
              note: d.reason ? String(d.reason) : null,
              created_by: toNullableUuid(d.createdBy || d.employeeId),
            },
            { onConflict: 'id' },
          );
          if (error) throw new Error(`فشل حفظ حركة المخزون في Supabase: ${error.message}`);
        }
        break;
      }
      case 'suppliers': {
        const payload = {
          id: rowId,
          org_id: orgId,
          name: String(d.name || ''),
          phone: d.phone ? String(d.phone) : null,
          email: d.email ? String(d.email) : null,
          address: d.address ? String(d.address) : null,
          note: d.notes ? String(d.notes) : null,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('suppliers').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ المورد في Supabase: ${error.message}`);
        break;
      }
      case 'customers': {
        const payload = {
          id: rowId,
          org_id: orgId,
          name: String(d.name || ''),
          phone: d.phone ? String(d.phone) : null,
          email: d.email ? String(d.email) : null,
          address: d.address ? String(d.address) : null,
          note: d.notes ? String(d.notes) : null,
          credit_limit: Number(d.creditLimit || 0),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('customers').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ العميل في Supabase: ${error.message}`);
        break;
      }
      case 'purchases': {
        const payload = {
          id: rowId,
          org_id: orgId,
          warehouse_id: toNullableUuid(d.warehouseId),
          supplier_id: toNullableUuid(d.supplierId),
          number: d.invoiceNumber ? String(d.invoiceNumber) : null,
          total: Number(d.subtotal || d.totalBase || 0),
          currency: String(d.currency || 'ILS'),
          exchange_rate: Number(d.exchangeRate || 1),
          note: d.notes ? String(d.notes) : null,
          purchased_at: String(d.purchasedAt || new Date().toISOString()),
          created_by: toNullableUuid(d.createdBy),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('purchases').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ فاتورة الشراء في Supabase: ${error.message}`);
        if (Array.isArray(d.items) && d.items.length > 0) {
          const itemRows = (d.items as Array<Record<string, unknown>>)
            .filter((it) => isUuid(it.productId))
            .map((it) => ({
              id: generateUuid(),
              org_id: orgId,
              purchase_id: rowId,
              product_id: String(it.productId),
              qty: Number(it.receivedQty || it.orderedQty || 0),
              unit_cost: Number(it.unitCost || 0),
            }));
          if (itemRows.length > 0) {
            await client.from('purchase_items').insert(itemRows);
          }
        }
        break;
      }
      case 'sales': {
        const payload = {
          id: rowId,
          org_id: orgId,
          branch_id: toNullableUuid(d.branchId),
          warehouse_id: toNullableUuid(d.warehouseId),
          customer_id: toNullableUuid(d.customerId),
          cashier_id: toNullableUuid(d.employeeId || d.createdBy),
          status: mapSaleStatusToDb(String(d.status || 'completed')),
          subtotal: Number(d.subtotal || 0),
          discount: Number(d.discountTotal || 0),
          tax: Number(d.taxTotal || 0),
          total: Number(d.totalAmount || 0),
          paid: Number(d.paidAmount || 0),
          currency: String(d.currency || 'ILS'),
          exchange_rate: Number(d.exchangeRate || 1),
          note: d.invoiceNumber ? String(d.invoiceNumber) : null,
          sold_at: String(d.soldAt || new Date().toISOString()),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('sales').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ فاتورة البيع في Supabase: ${error.message}`);
        if (op.isNew && Array.isArray(d.items) && d.items.length > 0) {
          const itemRows = (d.items as Array<Record<string, unknown>>)
            .filter((it) => isUuid(it.productId))
            .map((it) => ({
              id: generateUuid(),
              org_id: orgId,
              sale_id: rowId,
              product_id: String(it.productId),
              qty: Number(it.quantity || 0),
              unit_price: Number(it.unitPrice || 0),
              discount: Number(it.discountAmount || 0),
            }));
          if (itemRows.length > 0) {
            await client.from('sale_items').insert(itemRows);
          }
        }
        break;
      }
      case 'payments': {
        const payload = {
          id: rowId,
          org_id: orgId,
          sale_id: toNullableUuid(d.referenceId),
          customer_id: toNullableUuid(d.partyId),
          amount: Number(d.amount || 0),
          currency: String(d.currency || 'ILS'),
          exchange_rate: Number(d.exchangeRate || 1),
          method: mapPaymentMethodToDb(String(d.methodType || 'cash')),
          note: d.notes ? String(d.notes) : null,
          paid_at: String(d.paidAt || new Date().toISOString()),
          created_by: toNullableUuid(d.createdBy || d.employeeId),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('payments').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ الدفعة في Supabase: ${error.message}`);
        break;
      }
      case 'expenses': {
        const payload = {
          id: rowId,
          org_id: orgId,
          branch_id: toNullableUuid(d.branchId),
          category: String(d.category || 'other'),
          amount: Number(d.amount || 0),
          currency: String(d.currency || 'ILS'),
          exchange_rate: Number(d.exchangeRate || 1),
          note: String(d.title || d.receiptNote || ''),
          paid_at: String(d.spentAt || new Date().toISOString()),
          created_by: toNullableUuid(d.createdBy || d.employeeId),
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('expenses').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ المصروف في Supabase: ${error.message}`);
        break;
      }
      case 'accounts': {
        const dbType =
          d.type === 'liability' || d.type === 'equity' || d.type === 'revenue' || d.type === 'expense'
            ? String(d.type)
            : 'asset';
        const payload = {
          id: rowId,
          org_id: orgId,
          code: d.code ? String(d.code) : d.type === 'bank' ? '1020' : '1010',
          name: String(d.name || ''),
          type: dbType,
          is_active: true,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from('accounts').upsert(payload, { onConflict: 'id' });
        if (error) throw new Error(`فشل حفظ الحساب المالي في Supabase: ${error.message}`);
        accountMetaUpdates[rowId] = stripUndefined({
          uiType: d.type === 'bank' ? 'bank' : 'cash',
          balance: Number(d.balance || 0),
          storeId: d.storeId,
          currency: d.currency,
          reconciledBalance: d.reconciledBalance,
          lastReconciledAt: d.lastReconciledAt,
        });
        break;
      }
      default: {
        settingsOps.push({ ...op, data: d });
      }
    }
  }

  if (
    settingsOps.length > 0 ||
    Object.keys(accountMetaUpdates).length > 0 ||
    Object.keys(productMetaUpdates).length > 0
  ) {
    const existingSettings = await fetchOrganizationSettingsRaw(orgId);
    const collections: Record<string, Array<Record<string, unknown>>> = {
      ...(existingSettings.collections || {}),
    };

    for (const op of settingsOps) {
      const currentList = Array.isArray(collections[op.subcollection])
        ? [...collections[op.subcollection]]
        : [];
      const idx = currentList.findIndex((item) => item.id === op.id);
      const record = { ...op.data, id: op.id, orgId };
      if (idx >= 0) {
        currentList[idx] = record;
      } else {
        currentList.push(record);
      }
      collections[op.subcollection] = currentList;
    }

    const nextSettings: OrganizationSettingsBlob = {
      ...existingSettings,
      collections,
      accountMeta: {
        ...(existingSettings.accountMeta || {}),
        ...accountMetaUpdates,
      },
      productMeta: {
        ...(existingSettings.productMeta || {}),
        ...productMetaUpdates,
      },
    };

    const { error } = await client
      .from('organizations')
      .update({
        settings: stripUndefined(nextSettings as unknown as Record<string, unknown>),
        updated_at: new Date().toISOString(),
      })
      .eq('id', orgId);

    if (error) {
      throw new Error(`فشل حفظ البيانات في Supabase: ${error.message}`);
    }
  }
}

export async function listEmployeeAccessRequests(_orgId: string): Promise<EmployeeAccessRequest[]> {
  return [];
}

export async function revokeEmployeeAccessRequest(_orgId: string, _requestId: string): Promise<void> {
  // No-op when optional employee_access_requests table is not provisioned
}

export async function revokeEmployeeDirectLogin(
  orgId: string,
  emp: EmployeeProfile,
): Promise<EmployeeProfile> {
  const updated: EmployeeProfile = {
    ...emp,
    firstLoginVerified: false,
  };
  await saveOrgDoc(orgId, 'employees', updated, false);
  return updated;
}

export async function logAuditEvent(params: {
  orgId: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): Promise<void> {
  const record: AuditLogRecord = {
    id: generateUuid(),
    orgId: params.orgId,
    createdBy: params.actorUid,
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details,
    timestampIso: new Date().toISOString(),
  };
  await saveOrgDoc(params.orgId, 'audit_logs', record, true);
}

export type ThemeAndLang = { theme: ThemeMode; lang: AppLang };
