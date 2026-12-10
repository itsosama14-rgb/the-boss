import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSyncQueueItem,
  detectOfflineSaleConflict,
  enqueueUniqueSyncItem,
} from './offlineSyncLogic';
import { runAuthorizedGlobalSearch, runOfflineAiFallback } from './globalSearchLogic';
import type { Sale, StockLevel } from '../types/manager';

test('Phase 5 Offline Sync: prevents duplicate queue entries and detects multi-device stock conflicts', () => {
  const item = createSyncQueueItem({
    id: 'sq1',
    idempotencyKey: 'idem-offline-1',
    orgId: 'o1',
    deviceId: 'dev1',
    operationType: 'sale',
    payload: {},
  });
  let queue = enqueueUniqueSyncItem([], item);
  queue = enqueueUniqueSyncItem(queue, item); // duplicate attempt
  assert.equal(queue.length, 1);

  const offlineSale: Sale = {
    id: 'sale-off-1',
    orgId: 'o1',
    createdBy: 'e1',
    invoiceNumber: 'OFF-101',
    idempotencyKey: 'idem-offline-1',
    storeId: 's1',
    branchId: 'b1',
    warehouseId: 'w1',
    deviceId: 'dev1',
    employeeId: 'e1',
    employeeName: 'كاشير 1',
    pricingMode: 'retail',
    currency: 'ILS',
    exchangeRate: 1,
    baseCurrency: 'ILS',
    subtotal: 50,
    discountTotal: 0,
    taxTotal: 0,
    totalAmount: 50,
    totalBase: 50,
    cogsBase: 25,
    paidAmount: 50,
    debtAmount: 0,
    payments: [],
    items: [
      {
        productId: 'p1',
        productName: 'قميص',
        sku: 'S1',
        quantity: 3,
        unitPrice: 50,
        unitCost: 25,
        discountAmount: 0,
        taxAmount: 0,
        lineTotal: 150,
      },
    ],
    status: 'completed',
    syncStatus: 'pending_sync',
    soldAt: new Date().toISOString(),
  };

  // Duplicate already on server
  const dup = detectOfflineSaleConflict({
    offlineSale,
    serverIdempotencyKeys: new Set(['idem-offline-1']),
    serverStockLevels: new Map(),
    allowNegativeStock: false,
  });
  assert.equal(dup.status, 'duplicate_already_synced');

  // Another device sold the remaining stock while offline
  const conflict = detectOfflineSaleConflict({
    offlineSale,
    serverIdempotencyKeys: new Set(),
    serverStockLevels: new Map<string, StockLevel>([
      [
        'w1__p1',
        {
          id: 'w1__p1',
          orgId: 'o1',
          createdBy: 'u1',
          storeId: 's1',
          branchId: 'b1',
          warehouseId: 'w1',
          productId: 'p1',
          quantity: 1, // only 1 left, offline sale deducted 3
          reservedQuantity: 0,
        },
      ],
    ]),
    allowNegativeStock: false,
  });
  assert.equal(conflict.status, 'stock_conflict');
});

test('Phase 6 Global Search & Offline AI: enforces RBAC restrictions and normalizes Arabic queries', () => {
  const cashier = {
    roleKey: 'cashier',
    permissions: ['pos.sell' as const, 'sales.view' as const],
    isActive: true,
  };

  // Cashier cannot ask AI for net profit
  const blockedProfit = runOfflineAiFallback({
    question: 'كم أرباح هذا الشهر؟',
    member: cashier,
    baseCurrency: 'ILS',
    todaySales: 500,
    monthlySales: 4000,
    monthlyNetProfit: 1200,
    customerReceivables: 300,
    weeklyExpenses: 200,
    products: [],
    stockLevels: [],
    sales: [],
    customers: [],
    suppliers: [],
  });
  assert.match(blockedProfit.answerAr, /محصورة/);

  // Owner can open suppliers and search normalized Arabic
  const owner = { roleKey: 'owner', permissions: [], isActive: true };
  const navReply = runOfflineAiFallback({
    question: 'افتح صفحة الموردين',
    member: owner,
    baseCurrency: 'ILS',
    todaySales: 500,
    monthlySales: 4000,
    monthlyNetProfit: 1200,
    customerReceivables: 300,
    weeklyExpenses: 200,
    products: [],
    stockLevels: [],
    sales: [],
    customers: [],
    suppliers: [],
  });
  assert.equal(navReply.navigateTo, 'suppliers');

  const searchRes = runAuthorizedGlobalSearch({
    queryText: 'احمد',
    member: owner,
    products: [],
    sales: [],
    customers: [
      {
        id: 'c1',
        orgId: 'o1',
        createdBy: 'u1',
        name: 'أحمد محمد',
        phone: '0599',
        address: '',
        notes: '',
        debtBalance: 50,
        creditLimit: 500,
        loyaltyPoints: 0,
        totalPurchases: 200,
      },
    ],
    suppliers: [],
    employees: [],
    stores: [],
    branches: [],
    baseCurrency: 'ILS',
  });
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].items[0].title, 'أحمد محمد');
});
