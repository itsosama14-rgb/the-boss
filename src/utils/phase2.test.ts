import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEan13CheckDigit,
  findProductOrVariantByBarcode,
  generateInternalEan13,
  isValidEan13,
  isValidUpcA,
} from './barcodeLogic';
import {
  applyStockMovement,
  computeExpiringProducts,
  parseProductsCsv,
} from './inventoryLogic';
import type { Product, ProductVariant } from '../types/manager';

test('Phase 2 Barcode: EAN-13 check digit, internal generation, and UPC-A validation', () => {
  assert.equal(computeEan13CheckDigit('629104150021'), '3');
  assert.equal(isValidEan13('6291041500213'), true);
  assert.equal(isValidEan13('6291041500219'), false);

  const generated = generateInternalEan13(123456789);
  assert.equal(generated.length, 13);
  assert.equal(isValidEan13(generated), true);

  assert.equal(isValidUpcA('036000291452'), true);
});

test('Phase 2 Variant Lookup: barcode scan identifies exact variant over parent product', () => {
  const products: Product[] = [
    {
      id: 'p1',
      orgId: 'o1',
      createdBy: 'u1',
      storeId: 's1',
      name: 'قميص قطني',
      description: '',
      sku: 'SH-01',
      barcode: '2000000000018',
      barcodeType: 'EAN13',
      categoryId: 'c1',
      brand: 'M',
      purchaseCost: 20,
      retailPrice: 45,
      wholesalePrice: 35,
      taxRate: 16,
      supplierId: 'sup1',
      minStock: 5,
      unit: 'قطعة',
      isActive: true,
      hasVariants: true,
    },
  ];
  const variants: ProductVariant[] = [
    {
      id: 'v1',
      orgId: 'o1',
      createdBy: 'u1',
      productId: 'p1',
      name: 'أزرق - مقاس L',
      sku: 'SH-01-BL-L',
      barcode: '6291041500213',
      barcodeType: 'EAN13',
      attributes: { اللون: 'أزرق', المقاس: 'L' },
      purchaseCost: 22,
      retailPrice: 49,
      wholesalePrice: 38,
      minStock: 3,
      isActive: true,
    },
  ];

  const match = findProductOrVariantByBarcode({
    barcode: '6291041500213',
    products,
    variants,
  });
  assert.equal(match.found, true);
  assert.equal(match.product?.id, 'p1');
  assert.equal(match.variant?.id, 'v1');
});

test('Phase 2 Inventory: prevents negative stock by default and requires explicit reason', () => {
  assert.throws(
    () =>
      applyStockMovement({
        orgId: 'o1',
        storeId: 's1',
        branchId: 'b1',
        warehouseId: 'w1',
        productId: 'p1',
        productName: 'ساعة ذكية',
        quantityDelta: 5,
        movementType: 'manual_adjustment',
        employeeId: 'e1',
        employeeName: 'أحمد',
        reason: '   ',
        movementId: 'm1',
      }),
    /توثيق/,
  );

  assert.throws(
    () =>
      applyStockMovement({
        orgId: 'o1',
        storeId: 's1',
        branchId: 'b1',
        warehouseId: 'w1',
        productId: 'p1',
        productName: 'ساعة ذكية',
        quantityDelta: -3,
        movementType: 'sale',
        employeeId: 'e1',
        employeeName: 'أحمد',
        reason: 'بيع فاتورة #1',
        movementId: 'm2',
        existingLevel: {
          id: 'w1__p1',
          orgId: 'o1',
          createdBy: 'u1',
          storeId: 's1',
          branchId: 'b1',
          warehouseId: 'w1',
          productId: 'p1',
          quantity: 2,
          reservedQuantity: 0,
        },
      }),
    /الرصيد المخزني غير كافٍ/,
  );
});

test('Phase 2 Inventory: expiring alerts & CSV parser', () => {
  const nowMs = Date.UTC(2026, 11, 1);
  const expiring = computeExpiringProducts({
    products: [
      {
        id: 'p-exp',
        orgId: 'o1',
        createdBy: 'u1',
        storeId: 's1',
        name: 'دواء مسكن',
        description: '',
        sku: 'MED1',
        barcode: '123',
        barcodeType: 'CODE128',
        categoryId: 'c1',
        brand: 'B',
        purchaseCost: 5,
        retailPrice: 10,
        wholesalePrice: 8,
        taxRate: 0,
        supplierId: 'sup1',
        minStock: 2,
        unit: 'علبة',
        isActive: true,
        hasVariants: false,
        expiryDate: '2026-12-10',
      },
    ],
    stockLevels: [],
    withinDays: 15,
    nowMs,
  });
  assert.equal(expiring.length, 1);
  assert.equal(expiring[0].daysRemaining, 9);

  const parsed = parseProductsCsv('\uFEFFالاسم,SKU,الباركود,التكلفة,التجزئة,الجملة,الحد الأدنى,الوحدة\nقهوة عربية,COF1,6291041500213,12,25,20,10,كغ');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'قهوة عربية');
  assert.equal(parsed[0].retailPrice, 25);
});
