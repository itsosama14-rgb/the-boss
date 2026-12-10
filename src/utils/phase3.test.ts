import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAtomicSaleBundle, buildSaleReturnBundle } from './posLogic';
import type { CashSession, Customer, Product, StockLevel } from '../types/manager';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    orgId: 'o1',
    createdBy: 'u1',
    storeId: 's1',
    name: 'سماعة بلوتوث',
    description: '',
    sku: 'AUD-1',
    barcode: '6291041500213',
    barcodeType: 'EAN13',
    categoryId: 'c1',
    brand: 'M',
    purchaseCost: 40,
    retailPrice: 100,
    wholesalePrice: 80,
    taxRate: 10,
    supplierId: 'sup1',
    minStock: 2,
    unit: 'قطعة',
    isActive: true,
    hasVariants: false,
    ...overrides,
  };
}

function makeSession(): CashSession {
  return {
    id: 'cs1',
    orgId: 'o1',
    createdBy: 'e1',
    storeId: 's1',
    branchId: 'b1',
    deviceId: 'd1',
    cashierId: 'e1',
    cashierName: 'خالد',
    status: 'open',
    openedAt: new Date().toISOString(),
    openingBalance: 200,
    cashSalesTotal: 0,
    otherCashIn: 0,
    refundsTotal: 0,
    cashExpensesTotal: 0,
    expectedClosingBalance: 200,
  };
}

test('Phase 3 POS: atomic checkout deducts stock, calculates COGS/tax, and updates cash session & customer', () => {
  const levels = new Map<string, StockLevel>([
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
        quantity: 10,
        reservedQuantity: 0,
      },
    ],
  ]);

  const customer: Customer = {
    id: 'cust1',
    orgId: 'o1',
    createdBy: 'u1',
    name: 'أحمد علي',
    phone: '0599123456',
    address: 'رام الله',
    notes: '',
    debtBalance: 0,
    creditLimit: 500,
    loyaltyPoints: 0,
    totalPurchases: 0,
  };

  const bundle = buildAtomicSaleBundle({
    saleId: 'sale1',
    invoiceNumber: 'INV-1001',
    idempotencyKey: 'idem-1',
    existingIdempotencyKeys: new Set(),
    orgId: 'o1',
    storeId: 's1',
    branchId: 'b1',
    warehouseId: 'w1',
    deviceId: 'd1',
    employeeId: 'e1',
    employeeName: 'خالد',
    maxDiscountPercent: 20,
    allowNegativeStock: false,
    pricingMode: 'retail',
    currency: 'ILS',
    exchangeRateToBase: 1,
    baseCurrency: 'ILS',
    cart: [{ product: makeProduct(), quantity: 2 }], // 2 * 100 + 10% tax = 220
    invoiceDiscountPercent: 0,
    payments: [
      { methodId: 'pm-cash', methodName: 'نقداً', methodType: 'cash', amount: 120 },
      { methodId: 'pm-credit', methodName: 'آجل', methodType: 'credit', amount: 100 },
    ],
    customer,
    cashSession: makeSession(),
    stockLevelsMap: levels,
  });

  assert.equal(bundle.sale.totalAmount, 220);
  assert.equal(bundle.sale.cogsBase, 80); // 2 * 40
  assert.equal(bundle.sale.paidAmount, 120);
  assert.equal(bundle.sale.debtAmount, 100);
  assert.equal(bundle.updatedLevels[0].quantity, 8);
  assert.equal(bundle.movements[0].quantityDelta, -2);
  assert.equal(bundle.updatedCustomer?.debtBalance, 100);
  assert.equal(bundle.updatedCashSession?.expectedClosingBalance, 320);

  // Duplicate idempotency key blocked
  assert.throws(
    () =>
      buildAtomicSaleBundle({
        saleId: 'sale2',
        invoiceNumber: 'INV-1002',
        idempotencyKey: 'idem-1',
        existingIdempotencyKeys: new Set(['idem-1']),
        orgId: 'o1',
        storeId: 's1',
        branchId: 'b1',
        warehouseId: 'w1',
        deviceId: 'd1',
        employeeId: 'e1',
        employeeName: 'خالد',
        maxDiscountPercent: 20,
        allowNegativeStock: false,
        pricingMode: 'retail',
        currency: 'ILS',
        exchangeRateToBase: 1,
        baseCurrency: 'ILS',
        cart: [{ product: makeProduct(), quantity: 1 }],
        invoiceDiscountPercent: 0,
        payments: [{ methodId: 'pm-cash', methodName: 'نقداً', methodType: 'cash', amount: 110 }],
        cashSession: makeSession(),
        stockLevelsMap: levels,
      }),
    /منع الإرسال المكرر/,
  );

  // Return restores stock & cash session
  const retBundle = buildSaleReturnBundle({
    returnId: 'ret1',
    returnNumber: 'RET-1001',
    sale: bundle.sale,
    returnItems: [{ productId: 'p1', quantity: 1 }],
    refundMethod: 'cash',
    reason: 'مرتجع عميل',
    employeeId: 'e1',
    employeeName: 'خالد',
    stockLevelsMap: new Map([['w1__p1', bundle.updatedLevels[0]]]),
    cashSession: bundle.updatedCashSession,
  });

  assert.equal(retBundle.updatedLevels[0].quantity, 9);
  assert.equal(retBundle.returnRecord.totalRefund, 110);
  assert.equal(retBundle.updatedSale.status, 'partial_return');
  assert.equal(retBundle.updatedCashSession?.expectedClosingBalance, 210);
});
