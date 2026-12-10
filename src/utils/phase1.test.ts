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
