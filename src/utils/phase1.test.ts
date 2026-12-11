import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessBranch,
  canAccessSection,
  canAccessStore,
  canModifyMemberPermissions,
  hasPermission,
} from './rbac';
import { hashEmployeePin, PIN_MAX_ATTEMPTS, verifyEmployeePin } from './pinAuth';
import { computeExecutiveDashboard } from './dashboardMetrics';
import { arabicMatch, DEFAULT_PAYMENT_METHODS } from './i18n';
import { normalizePaymentMethodsForOrg, stripUndefined } from './firestoreSanitize';
import { buildSidebarGroups } from './sidebarCatalog';

test('Phase 1 RBAC: owner has full access, cashier is restricted to POS/sales/customers', () => {
  const owner = { uid: 'u1', roleKey: 'owner', permissions: [], storeIds: [], branchIds: [], isActive: true };
  const cashier = {
    uid: 'u2',
    roleKey: 'cashier',
    permissions: ['pos.sell' as const, 'sales.view' as const, 'customers.manage' as const],
    storeIds: ['store-1'],
    branchIds: ['branch-1'],
    isActive: true,
  };

  assert.equal(hasPermission(owner, 'accounting.manage'), true);
  assert.equal(canAccessSection(owner, 'employees'), true);
  assert.equal(canAccessSection(cashier, 'pos'), true);
  assert.equal(canAccessSection(cashier, 'accounting'), false);
  assert.equal(canAccessSection(cashier, 'employees'), false);
  assert.equal(canAccessStore(cashier, 'store-1'), true);
  assert.equal(canAccessStore(cashier, 'store-2'), false);
  assert.equal(canAccessBranch(cashier, 'branch-1'), true);
  assert.equal(canAccessBranch(cashier, 'branch-2'), false);
});

test('Phase 1 RBAC: accountant cannot escalate own permissions or assign owner role', () => {
  const accountant = {
    uid: 'u-acc',
    roleKey: 'accountant',
    permissions: ['accounting.view' as const, 'accounting.manage' as const],
    isActive: true,
  };
  const selfEscalation = canModifyMemberPermissions(accountant, 'u-acc', 'owner');
  assert.equal(selfEscalation.allowed, false);

  const supervisor = {
    uid: 'u-sup',
    roleKey: 'branch_supervisor',
    permissions: ['employees.manage' as const],
    isActive: true,
  };
  assert.equal(canModifyMemberPermissions(supervisor, 'u-cashier', 'owner').allowed, false);
  assert.equal(canModifyMemberPermissions(supervisor, 'u-cashier', 'cashier').allowed, true);
});

test('Phase 1 PIN Security: salted scrypt hashing, timing-safe check, deactivation, and 5-attempt lockout', () => {
  const { hash, salt } = hashEmployeePin('4829');
  assert.notEqual(hash, '4829');
  assert.equal(salt.length, 32);

  const okRes = verifyEmployeePin({
    pin: '4829',
    pinHash: hash,
    pinSalt: salt,
    failedAttempts: 0,
    isActive: true,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.statusCode, 200);

  // Deactivated employee blocked immediately
  const inactiveRes = verifyEmployeePin({
    pin: '4829',
    pinHash: hash,
    pinSalt: salt,
    failedAttempts: 0,
    isActive: false,
  });
  assert.equal(inactiveRes.ok, false);
  assert.equal(inactiveRes.statusCode, 403);

  // Lockout after 5 failed attempts
  const nowMs = Date.UTC(2026, 11, 10, 12, 0, 0);
  let failedAttempts = 0;
  let lockedUntil: string | null = null;
  for (let i = 0; i < PIN_MAX_ATTEMPTS; i++) {
    const attempt = verifyEmployeePin({
      pin: '0000',
      pinHash: hash,
      pinSalt: salt,
      failedAttempts,
      lockedUntil,
      isActive: true,
      nowMs,
    });
    failedAttempts = attempt.nextFailedAttempts;
    lockedUntil = attempt.nextLockedUntil;
  }
  assert.ok(lockedUntil !== null);
  const blockedEvenWithCorrectPin = verifyEmployeePin({
    pin: '4829',
    pinHash: hash,
    pinSalt: salt,
    failedAttempts,
    lockedUntil,
    isActive: true,
    nowMs: nowMs + 60_000,
  });
  assert.equal(blockedEvenWithCorrectPin.ok, false);
  assert.equal(blockedEvenWithCorrectPin.statusCode, 429);
});

test('Phase 1 Executive Dashboard: returns zero metrics with empty database (no fake data)', () => {
  const empty = computeExecutiveDashboard({
    stores: [],
    branches: [],
    products: [],
    variants: [],
    stockLevels: [],
    sales: [],
    returns: [],
    expenses: [],
    customers: [],
    suppliers: [],
    cashSessions: [],
    notifications: [],
    syncQueue: [],
    filter: { preset: 'today' },
  });
  assert.equal(empty.todaySales, 0);
  assert.equal(empty.grossProfit, 0);
  assert.equal(empty.netProfit, 0);
  assert.equal(empty.inventoryValue, 0);
  assert.equal(empty.recentInvoices.length, 0);
});

test('Phase 1 Arabic Search Normalization: matches hamza/alef and teh marbuta variants', () => {
  assert.equal(arabicMatch('إدارة المتاجر الحديثة', 'اداره'), true);
  assert.equal(arabicMatch('شركة الأمل للتجارة', 'الامل'), true);
});

test('Phase 1 Firestore Sanitization: strips nested undefined while preserving FieldValue sentinels and normalizes payment methods', () => {
  class FakeFieldValue {
    readonly _methodName = 'serverTimestamp';
    readonly optionalProp: undefined = undefined;
  }
  const sentinel = new FakeFieldValue();
  const createdAt = new Date('2026-12-10T00:00:00Z');
  const cleaned = stripUndefined({
    id: 'pm_cash',
    requiresIntegration: undefined,
    nested: { keep: 1, drop: undefined, keepNull: null },
    items: [1, undefined, { a: 'x', b: undefined }],
    updatedAt: sentinel,
    createdAt,
  });

  assert.equal('requiresIntegration' in cleaned, false);
  assert.deepEqual(cleaned.nested, { keep: 1, keepNull: null });
  assert.deepEqual(cleaned.items, [1, { a: 'x' }]);
  assert.equal(cleaned.updatedAt, sentinel);
  assert.equal(cleaned.createdAt, createdAt);

  const normalizedMethods = normalizePaymentMethodsForOrg(DEFAULT_PAYMENT_METHODS, ['cash', 'card']);
  const cash = normalizedMethods.find((m) => m.id === 'pm_cash');
  const bop = normalizedMethods.find((m) => m.id === 'pm_bank_of_palestine');
  assert.ok(cash);
  assert.equal(cash.requiresIntegration, false);
  assert.equal(cash.isActive, true);
  assert.ok(bop);
  assert.equal(bop.requiresIntegration, true);
  assert.equal(bop.isActive, false);
  for (const m of normalizedMethods) {
    assert.equal(typeof m.requiresIntegration, 'boolean');
  }
});

test('Stage 1 Glassy Sidebar Catalog: groups sections cleanly, enforces RBAC, and supports Arabic search', () => {
  const ownerGroups = buildSidebarGroups({ roleKey: 'owner', permissions: [], isActive: true }, 'ar', '');
  assert.equal(ownerGroups.length, 3);
  assert.equal(
    ownerGroups.reduce((sum, g) => sum + g.items.length, 0),
    16,
  );

  const cashierGroups = buildSidebarGroups(
    { roleKey: 'cashier', permissions: ['pos.sell', 'sales.view', 'customers.manage'], isActive: true },
    'ar',
    '',
  );
  const cashierIds = cashierGroups.flatMap((g) => g.items.map((i) => i.id));
  assert.equal(cashierIds.includes('pos'), true);
  assert.equal(cashierIds.includes('accounting'), false);
  assert.equal(cashierIds.includes('employees'), false);

  const inactiveGroups = buildSidebarGroups({ roleKey: 'owner', permissions: [], isActive: false }, 'ar', '');
  assert.equal(inactiveGroups.length, 0);

  const searchResult = buildSidebarGroups({ roleKey: 'owner', permissions: [], isActive: true }, 'ar', 'مبيعات');
  assert.equal(
    searchResult.flatMap((g) => g.items).some((i) => i.id === 'sales'),
    true,
  );
});

test('Stage 2 Dashboard V35: computes real period-over-period deltas, payment breakdown, and inventory health with zero fake numbers', () => {
  const empty = computeExecutiveDashboard({
    stores: [],
    branches: [],
    products: [],
    variants: [],
    stockLevels: [],
    sales: [],
    returns: [],
    expenses: [],
    customers: [],
    suppliers: [],
    cashSessions: [],
    notifications: [],
    syncQueue: [],
    filter: { preset: 'today' },
  });
  assert.equal(empty.salesDeltaPct, null);
  assert.equal(empty.inventoryHealthPct, 0);
  assert.equal(empty.collectionRatePct, 0);
  assert.equal(empty.paymentBreakdown.length, 0);

  const now = new Date('2026-12-11T12:00:00.000Z');
  const todayIso = '2026-12-11T10:00:00.000Z';
  const yesterdayIso = '2026-12-10T10:00:00.000Z';

  const metrics = computeExecutiveDashboard({
    stores: [{ id: 's1', orgId: 'o1', createdBy: 'u1', name: 'متجر 1', code: 'S1', baseCurrency: 'ILS', phone: '', address: '', isActive: true }],
    branches: [{ id: 'b1', orgId: 'o1', createdBy: 'u1', storeId: 's1', name: 'فرع 1', code: 'B1', phone: '', address: '', isMain: true, isActive: true }],
    products: [
      { id: 'p1', orgId: 'o1', createdBy: 'u1', storeId: 's1', name: 'منتج 1', description: '', sku: 'SKU1', barcode: '123', barcodeType: 'INTERNAL', categoryId: '', brand: '', taxRate: 0, supplierId: '', purchaseCost: 10, retailPrice: 20, wholesalePrice: 15, minStock: 5, unit: 'قطعة', hasVariants: false, isActive: true },
      { id: 'p2', orgId: 'o1', createdBy: 'u1', storeId: 's1', name: 'منتج 2', description: '', sku: 'SKU2', barcode: '456', barcodeType: 'INTERNAL', categoryId: '', brand: '', taxRate: 0, supplierId: '', purchaseCost: 10, retailPrice: 20, wholesalePrice: 15, minStock: 5, unit: 'قطعة', hasVariants: false, isActive: true },
    ],
    variants: [],
    stockLevels: [
      { id: 'sl1', orgId: 'o1', createdBy: 'u1', storeId: 's1', branchId: 'b1', warehouseId: 'w1', productId: 'p1', quantity: 20, reservedQuantity: 0 },
      { id: 'sl2', orgId: 'o1', createdBy: 'u1', storeId: 's1', branchId: 'b1', warehouseId: 'w1', productId: 'p2', quantity: 2, reservedQuantity: 0 },
    ],
    sales: [
      {
        id: 'sale_prev',
        orgId: 'o1',
        createdBy: 'u1',
        invoiceNumber: 'INV-1',
        storeId: 's1',
        branchId: 'b1',
        warehouseId: 'w1',
        employeeId: 'e1',
        employeeName: 'أحمد',
        pricingMode: 'retail',
        currency: 'ILS',
        exchangeRate: 1,
        baseCurrency: 'ILS',
        items: [],
        subtotal: 100,
        discountTotal: 0,
        taxTotal: 0,
        totalAmount: 100,
        totalBase: 100,
        cogsBase: 60,
        payments: [{ methodId: 'pm_cash', methodName: 'نقداً', methodType: 'cash', amount: 100 }],
        paidAmount: 100,
        debtAmount: 0,
        status: 'completed',
        syncStatus: 'synced',
        deviceId: 'd1',
        idempotencyKey: 'k1',
        soldAt: yesterdayIso,
      },
      {
        id: 'sale_today',
        orgId: 'o1',
        createdBy: 'u1',
        invoiceNumber: 'INV-2',
        storeId: 's1',
        branchId: 'b1',
        warehouseId: 'w1',
        employeeId: 'e1',
        employeeName: 'أحمد',
        pricingMode: 'retail',
        currency: 'ILS',
        exchangeRate: 1,
        baseCurrency: 'ILS',
        items: [],
        subtotal: 150,
        discountTotal: 0,
        taxTotal: 0,
        totalAmount: 150,
        totalBase: 150,
        cogsBase: 80,
        payments: [
          { methodId: 'pm_cash', methodName: 'نقداً', methodType: 'cash', amount: 120 },
          { methodId: 'pm_credit', methodName: 'آجل / ذمم', methodType: 'credit', amount: 30 },
        ],
        paidAmount: 120,
        debtAmount: 30,
        status: 'completed',
        syncStatus: 'synced',
        deviceId: 'd1',
        idempotencyKey: 'k2',
        soldAt: todayIso,
      },
    ],
    returns: [],
    expenses: [],
    customers: [],
    suppliers: [],
    cashSessions: [],
    notifications: [],
    syncQueue: [],
    filter: { preset: 'today' },
    now,
  });

  assert.equal(metrics.filteredSales, 150);
  assert.equal(metrics.salesDeltaPct, 50);
  assert.equal(metrics.inventoryHealthPct, 50);
  assert.equal(metrics.collectionRatePct, 80);
  assert.equal(metrics.paymentBreakdown.length, 2);
});
