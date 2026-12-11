import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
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

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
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

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName || params.email.split('@')[0] || 'المدير',
      preferredTheme: 'dark',
      preferredLang: 'ar',
      mfaEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, stripUndefined(profile));
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'preferredTheme' | 'preferredLang' | 'defaultOrgId' | 'mfaEnabled'>>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserOrganizations(uid: string): Promise<OrgLink[]> {
  const path = `users/${uid}/org_links`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'org_links'), limit(50)));
    return snap.docs.map((d) => d.data() as OrgLink);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
    roleKey: string;
    pinHash?: string;
    pinSalt?: string;
  }>;
  enabledPaymentTypes: string[];
  deviceId: string;
}

export async function createOrganizationFromWizard(payload: WizardSetupPayload): Promise<string> {
  const orgId = makeId('org');
  const storeId = makeId('store');
  const nowIso = new Date().toISOString();
  const safeDisplayName = payload.displayName.trim() || payload.email.split('@')[0] || 'المدير';
  const safeTaxRate = Number.isFinite(payload.taxRate) ? Math.min(100, Math.max(0, payload.taxRate)) : 0;
  const safeDeviceId = /^[a-zA-Z0-9_-]{1,128}$/.test(payload.deviceId) ? payload.deviceId : makeId('dev');
  const orgRef = doc(db, 'organizations', orgId);

  // 1. Organization (must be committed BEFORE subcollection batch so firestore.rules isOrgOwner(orgId) resolves against committed state)
  const orgDoc: Organization = {
    id: orgId,
    name: payload.orgName.trim(),
    businessType: payload.businessType,
    ownerId: payload.uid,
    baseCurrency: payload.baseCurrency,
    taxRate: safeTaxRate,
    setupCompleted: true,
    designConfig: DEFAULT_DESIGN_CONFIG,
    invoiceConfig: {
      ...DEFAULT_INVOICE_CONFIG,
      headerTitle: payload.orgName.trim(),
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(orgRef, stripUndefined(orgDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}`);
  }

  const batch = writeBatch(db);

  // 2. Owner link under user
  const orgLink: OrgLink = {
    orgId,
    orgName: payload.orgName.trim(),
    roleKey: 'owner',
    createdAt: serverTimestamp(),
  };
  batch.set(doc(db, 'users', payload.uid, 'org_links', orgId), stripUndefined(orgLink));

  // 3. Owner membership inside org
  const ownerMember: OrganizationMember = {
    uid: payload.uid,
    email: payload.email,
    displayName: safeDisplayName,
    roleKey: 'owner',
    permissions: BUILT_IN_ROLES.owner.permissions,
    storeIds: [],
    branchIds: [],
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', orgId, 'members', payload.uid), stripUndefined(ownerMember));

  // 4. First Store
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', orgId, 'stores', storeId), stripUndefined(storeDoc));

  // 5. Branches
  const createdBranchIds: string[] = [];
  const branchList =
    payload.branches.length > 0
      ? payload.branches
      : [{ name: 'الفرع الرئيسي', address: payload.firstStoreAddress, phone: payload.firstStorePhone }];

  branchList.forEach((b, idx) => {
    const branchId = makeId('branch');
    createdBranchIds.push(branchId);
    const branchDoc: Branch = {
      id: branchId,
      orgId,
      createdBy: payload.uid,
      storeId,
      name: b.name.trim(),
      code: `BR-0${idx + 1}`,
      phone: b.phone.trim(),
      address: b.address.trim(),
      isMain: idx === 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'branches', branchId), stripUndefined(branchDoc));
  });

  // 6. Warehouses
  const warehouseList =
    payload.warehouses.length > 0
      ? payload.warehouses
      : [{ name: 'المستودع الرئيسي', branchIndex: 0 }];

  warehouseList.forEach((w, idx) => {
    const whId = makeId('wh');
    const targetBranchId = createdBranchIds[w.branchIndex] ?? createdBranchIds[0];
    const whDoc: Warehouse = {
      id: whId,
      orgId,
      createdBy: payload.uid,
      storeId,
      branchId: targetBranchId,
      name: w.name.trim(),
      code: `WH-0${idx + 1}`,
      isDefault: idx === 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'warehouses', whId), stripUndefined(whDoc));
  });

  // 7. Built-in Roles
  (Object.keys(BUILT_IN_ROLES) as Array<keyof typeof BUILT_IN_ROLES>).forEach((roleKey) => {
    const roleDef = BUILT_IN_ROLES[roleKey];
    const rDoc: RoleDefinition = {
      id: `role_${roleKey}`,
      orgId,
      createdBy: payload.uid,
      key: roleKey,
      nameAr: roleDef.nameAr,
      nameEn: roleDef.nameEn,
      permissions: roleDef.permissions,
      isSystem: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'roles', rDoc.id), stripUndefined(rDoc));
  });

  // 8. Initial Employees
  for (const emp of payload.initialEmployees) {
    if (!emp.name.trim()) continue;
    const empId = makeId('emp');
    const roleKey = (emp.roleKey as keyof typeof BUILT_IN_ROLES) || 'cashier';
    const perms = BUILT_IN_ROLES[roleKey]?.permissions ?? BUILT_IN_ROLES.cashier.permissions;
    const empDoc: EmployeeProfile = {
      id: empId,
      orgId,
      createdBy: payload.uid,
      name: emp.name.trim(),
      email: emp.email.trim(),
      phone: emp.phone.trim(),
      roleKey,
      permissions: perms,
      storeIds: [storeId],
      branchIds: createdBranchIds,
      ...(emp.pinHash && emp.pinSalt ? { pinHash: emp.pinHash, pinSalt: emp.pinSalt } : {}),
      failedPinAttempts: 0,
      lockedUntil: null,
      isActive: true,
      maxDiscountPercent: roleKey === 'owner' ? 100 : 10,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'employees', empId), stripUndefined(empDoc));
  }

  // 9. Payment Methods
  DEFAULT_PAYMENT_METHODS.forEach((pm) => {
    const pmId = `pm_${pm.type}`;
    const pmDoc: PaymentMethodConfig = {
      id: pmId,
      orgId,
      createdBy: payload.uid,
      nameAr: pm.nameAr,
      nameEn: pm.nameEn,
      type: pm.type,
      isActive: payload.enabledPaymentTypes.includes(pm.type),
      requiresIntegration: Boolean(pm.requiresIntegration),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'payment_methods', pmId), stripUndefined(pmDoc));
  });

  // 10. Default Currencies & Financial Accounts
  CURRENCY_CATALOG.filter((c) => ['ILS', 'USD', 'JOD', payload.baseCurrency].includes(c.code)).forEach((c) => {
    const currDoc: CurrencyConfig = {
      id: `cur_${c.code}`,
      orgId,
      createdBy: payload.uid,
      code: c.code,
      nameAr: c.nameAr,
      symbol: c.symbol,
      rateToBase: c.code === payload.baseCurrency ? 1 : c.code === 'USD' ? 3.7 : c.code === 'JOD' ? 5.2 : 1,
      isBase: c.code === payload.baseCurrency,
      updatedAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'organizations', orgId, 'currencies', currDoc.id), stripUndefined(currDoc));
  });

  const cashAcc: FinancialAccount = {
    id: 'acc_cash_main',
    orgId,
    createdBy: payload.uid,
    name: 'الصندوق النقدي الرئيسي',
    type: 'cash',
    storeId,
    currency: payload.baseCurrency,
    balance: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const bankAcc: FinancialAccount = {
    id: 'acc_bank_main',
    orgId,
    createdBy: payload.uid,
    name: 'الحساب البنكي الرئيسي',
    type: 'bank',
    storeId,
    currency: payload.baseCurrency,
    balance: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', orgId, 'accounts', cashAcc.id), stripUndefined(cashAcc));
  batch.set(doc(db, 'organizations', orgId, 'accounts', bankAcc.id), stripUndefined(bankAcc));

  // 11. Register current device
  const deviceDoc: DeviceRecord = {
    id: safeDeviceId,
    orgId,
    createdBy: payload.uid,
    name: 'جهاز الإدارة الرئيسي',
    deviceType: 'desktop',
    storeId,
    branchId: createdBranchIds[0],
    isActive: true,
    revokedAt: null,
    lastSyncAt: nowIso,
    connectionStatus: 'online',
    pendingOpsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', orgId, 'devices', deviceDoc.id), stripUndefined(deviceDoc));

  // 12. Audit Log
  const auditDoc: AuditLogRecord = {
    id: makeId('audit'),
    orgId,
    createdBy: payload.uid,
    actorUid: payload.uid,
    actorName: safeDisplayName,
    action: 'تأسيس المنشأة',
    entityType: 'organization',
    entityId: orgId,
    details: `تم إنشاء منشأة ${payload.orgName} وإعداد المتجر والفرع والمستودع الأساسي.`,
    timestampIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'organizations', orgId, 'audit_logs', auditDoc.id), stripUndefined(auditDoc));

  try {
    await batch.commit();
    return orgId;
  } catch (error) {
    await deleteDoc(orgRef).catch(() => undefined);
    handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}`);
  }
}

export async function fetchOrgCollection<T>(orgId: string, subcollection: string, maxRows = 300): Promise<T[]> {
  const path = `organizations/${orgId}/${subcollection}`;
  try {
    const snap = await getDocs(query(collection(db, 'organizations', orgId, subcollection), limit(maxRows)));
    return snap.docs.map((d) => d.data() as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOrganizationBundle(orgId: string, uid: string) {
  const orgRef = doc(db, 'organizations', orgId);
  let organization: Organization | null = null;
  try {
    const snap = await getDoc(orgRef);
    organization = snap.exists() ? (snap.data() as Organization) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `organizations/${orgId}`);
  }

  let currentMember: OrganizationMember | null = null;
  try {
    const mSnap = await getDoc(doc(db, 'organizations', orgId, 'members', uid));
    currentMember = mSnap.exists() ? (mSnap.data() as OrganizationMember) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `organizations/${orgId}/members/${uid}`);
  }

  if (!currentMember && organization?.ownerId === uid) {
    currentMember = {
      uid,
      email: '',
      displayName: 'المالك',
      roleKey: 'owner',
      permissions: BUILT_IN_ROLES.owner.permissions,
      storeIds: [],
      branchIds: [],
      isActive: true,
    };
  }

  const [
    stores,
    branches,
    warehouses,
    roles,
    employees,
    devices,
    categories,
    products,
    variants,
    barcodes,
    stockLevels,
    stockMovements,
    stockCounts,
    stockTransfers,
    suppliers,
    customers,
    purchases,
    sales,
    returns,
    payments,
    paymentMethods,
    expenses,
    accounts,
    currencies,
    cashSessions,
    notifications,
    auditLogs,
  ] = await Promise.all([
    fetchOrgCollection<Store>(orgId, 'stores'),
    fetchOrgCollection<Branch>(orgId, 'branches'),
    fetchOrgCollection<Warehouse>(orgId, 'warehouses'),
    fetchOrgCollection<RoleDefinition>(orgId, 'roles'),
    fetchOrgCollection<EmployeeProfile>(orgId, 'employees'),
    fetchOrgCollection<DeviceRecord>(orgId, 'devices'),
    fetchOrgCollection<Category>(orgId, 'categories'),
    fetchOrgCollection<Product>(orgId, 'products'),
    fetchOrgCollection<ProductVariant>(orgId, 'product_variants'),
    fetchOrgCollection<BarcodeRecord>(orgId, 'barcodes'),
    fetchOrgCollection<StockLevel>(orgId, 'stock_levels', 500),
    fetchOrgCollection<StockMovement>(orgId, 'stock_movements', 500),
    fetchOrgCollection<StockCount>(orgId, 'stock_counts'),
    fetchOrgCollection<StockTransfer>(orgId, 'stock_transfers'),
    fetchOrgCollection<Supplier>(orgId, 'suppliers'),
    fetchOrgCollection<Customer>(orgId, 'customers'),
    fetchOrgCollection<Purchase>(orgId, 'purchases'),
    fetchOrgCollection<Sale>(orgId, 'sales', 500),
    fetchOrgCollection<ReturnRecord>(orgId, 'returns'),
    fetchOrgCollection<PaymentRecord>(orgId, 'payments', 500),
    fetchOrgCollection<PaymentMethodConfig>(orgId, 'payment_methods'),
    fetchOrgCollection<ExpenseRecord>(orgId, 'expenses'),
    fetchOrgCollection<FinancialAccount>(orgId, 'accounts'),
    fetchOrgCollection<CurrencyConfig>(orgId, 'currencies'),
    fetchOrgCollection<CashSession>(orgId, 'cash_sessions'),
    fetchOrgCollection<NotificationItem>(orgId, 'notifications'),
    fetchOrgCollection<AuditLogRecord>(orgId, 'audit_logs'),
  ]);

  return {
    organization,
    currentMember,
    stores,
    branches,
    warehouses,
    roles,
    employees,
    devices,
    categories,
    products,
    variants,
    barcodes,
    stockLevels,
    stockMovements,
    stockCounts,
    stockTransfers,
    suppliers,
    customers,
    purchases,
    sales,
    returns,
    payments,
    paymentMethods,
    expenses,
    accounts,
    currencies,
    cashSessions,
    notifications,
    auditLogs,
  };
}

export async function saveOrgDoc<T extends { id: string; orgId: string; createdBy: string }>(
  orgId: string,
  subcollection: string,
  data: T,
  isNew: boolean,
): Promise<void> {
  const path = `organizations/${orgId}/${subcollection}/${data.id}`;
  try {
    const clean = stripUndefined(data as Record<string, unknown>);
    if (isNew) {
      await setDoc(doc(db, 'organizations', orgId, subcollection, data.id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { createdAt: _ca, ...rest } = clean;
      await setDoc(
        doc(db, 'organizations', orgId, subcollection, data.id),
        {
          ...rest,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteOrgDoc(orgId: string, subcollection: string, docId: string): Promise<void> {
  const path = `organizations/${orgId}/${subcollection}/${docId}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, subcollection, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateOrganizationSettings(
  orgId: string,
  updates: Partial<Pick<Organization, 'name' | 'businessType' | 'baseCurrency' | 'taxRate' | 'invoiceConfig' | 'designConfig'>>,
): Promise<void> {
  const path = `organizations/${orgId}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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
  const batch = writeBatch(db);
  for (const op of operations) {
    const ref = doc(db, 'organizations', orgId, op.subcollection, op.id);
    const clean = stripUndefined(op.data);
    if (op.isNew) {
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { createdAt: _ca, ...rest } = clean;
      batch.set(
        ref,
        {
          ...rest,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/batch`);
  }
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
    id: makeId('audit'),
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
