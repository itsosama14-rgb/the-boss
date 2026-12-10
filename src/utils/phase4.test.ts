import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeCashSession,
  computeFinancialSummary,
  convertCurrencyPreservingHistory,
  receivePurchaseGoods,
} from './accountingLogic';
import type { Purchase, Sale } from '../types/manager';

test('Phase 4 Accounting: separates total sales, cash received, COGS, gross profit, and net profit accurately', () => {
  const sale: Sale = {
    id: 's1',
    orgId: 'o1',
    createdBy: 'u1',
    invoiceNumber: 'INV-1',
    idempotencyKey: 'k1',
    storeId: 'st1',
    branchId: 'b1',
    warehouseId: 'w1',
    deviceId: 'd1',
    employeeId: 'e1',
    employeeName: 'سالم',
    pricingMode: 'retail',
    currency: 'USD',
    exchangeRate: 3.7, // historical rate at time of sale
    baseCurrency: 'ILS',
    subtotal: 100,
    discountTotal: 0,
    taxTotal: 0,
    totalAmount: 100,
    totalBase: convertCurrencyPreservingHistory(100, 3.7), // 370 ILS preserved
    cogsBase: 200,
    paidAmount: 50,
    debtAmount: 50,
    payments: [],
    items: [],
    status: 'completed',
    syncStatus: 'synced',
    soldAt: '2026-12-10T10:00:00.000Z',
  };

  const summary = computeFinancialSummary({
    sales: [sale],
    returns: [],
    payments: [
      {
        id: 'pay1',
        orgId: 'o1',
        createdBy: 'u1',
        direction: 'sale_payment',
        storeId: 'st1',
        branchId: 'b1',
        accountId: 'acc1',
        methodType: 'cash',
        methodName: 'نقداً',
        currency: 'USD',
        exchangeRate: 3.7,
        baseCurrency: 'ILS',
        amount: 50,
        amountBase: 185,
        employeeId: 'e1',
        employeeName: 'سالم',
        notes: '',
        paidAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    expenses: [
      {
        id: 'exp1',
        orgId: 'o1',
        createdBy: 'u1',
        category: 'electricity',
        title: 'فاتورة كهرباء',
        storeId: 'st1',
        branchId: 'b1',
        accountId: 'acc1',
        currency: 'ILS',
        exchangeRate: 1,
        baseCurrency: 'ILS',
        amount: 40,
        amountBase: 40,
        employeeId: 'e1',
        employeeName: 'سالم',
        spentAt: '2026-12-10T11:00:00.000Z',
      },
    ],
    purchases: [],
    customers: [
      {
        id: 'c1',
        orgId: 'o1',
        createdBy: 'u1',
        name: 'عميل 1',
        phone: '0599',
        address: '',
        notes: '',
        debtBalance: 185,
        creditLimit: 1000,
        loyaltyPoints: 0,
        totalPurchases: 370,
      },
    ],
    suppliers: [],
  });

  // 370 sales - 200 COGS = 170 gross profit; 170 - 40 expenses = 130 net profit
  assert.equal(summary.totalSales, 370);
  assert.equal(summary.cashReceived, 185);
  assert.equal(summary.outstandingReceivables, 185);
  assert.equal(summary.costOfGoodsSold, 200);
  assert.equal(summary.grossProfit, 170);
  assert.equal(summary.netProfit, 130);
  // Historical sale totalBase stays 370 even if current rate changes later
  assert.equal(sale.totalBase, 370);
});

test('Phase 4 Purchases & Cash Session: partial receiving updates stock & closing calculates difference', () => {
  const purchase: Purchase = {
    id: 'pur1',
    orgId: 'o1',
    createdBy: 'u1',
    invoiceNumber: 'PUR-01',
    storeId: 'st1',
    branchId: 'b1',
    warehouseId: 'w1',
    supplierId: 'sup1',
    supplierName: 'مورد النور',
    status: 'ordered',
    currency: 'ILS',
    exchangeRate: 1,
    baseCurrency: 'ILS',
    subtotal: 500,
    totalBase: 500,
    paidAmount: 0,
    remainingDebt: 500,
    items: [
      {
        productId: 'p1',
        productName: 'حذاء رياضي',
        orderedQty: 10,
        receivedQty: 0,
        unitCost: 50,
        lineTotal: 500,
      },
    ],
    notes: '',
    purchasedAt: '2026-12-10T09:00:00.000Z',
  };

  const partial = receivePurchaseGoods({
    purchase,
    deliveries: [{ productId: 'p1', receivedNow: 6 }],
    employeeId: 'u1',
    employeeName: 'المدير',
    stockLevelsMap: new Map(),
  });
  assert.equal(partial.updatedPurchase.status, 'partial');
  assert.equal(partial.updatedLevels[0].quantity, 6);

  const closed = closeCashSession({
    session: {
      id: 'cs1',
      orgId: 'o1',
      createdBy: 'e1',
      storeId: 'st1',
      branchId: 'b1',
      deviceId: 'd1',
      cashierId: 'e1',
      cashierName: 'خالد',
      status: 'open',
      openedAt: '2026-12-10T08:00:00.000Z',
      openingBalance: 100,
      cashSalesTotal: 250,
      otherCashIn: 0,
      refundsTotal: 20,
      cashExpensesTotal: 30,
      expectedClosingBalance: 300,
    },
    actualClosingBalance: 295,
  });
  assert.equal(closed.status, 'closed');
  assert.equal(closed.difference, -5);
});
