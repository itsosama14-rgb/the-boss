import type {
  Product,
  ProductVariant,
  Sale,
  StockLevel,
  StockMovement,
  StockMovementType,
} from '../types/manager';

export function buildStockLevelId(warehouseId: string, productId: string, variantId?: string): string {
  return variantId ? `${warehouseId}__${productId}__${variantId}` : `${warehouseId}__${productId}`;
}

export interface ApplyStockMovementInput {
  orgId: string;
  storeId: string;
  branchId: string;
  warehouseId: string;
  destinationWarehouseId?: string;
  productId: string;
  variantId?: string;
  productName: string;
  quantityDelta: number;
  movementType: StockMovementType;
  employeeId: string;
  employeeName: string;
  referenceId?: string;
  reason: string;
  allowNegativeStock?: boolean;
  existingLevel?: StockLevel;
  movementId: string;
  occurredAt?: string;
}

export function applyStockMovement(input: ApplyStockMovementInput): {
  nextLevel: StockLevel;
  movement: StockMovement;
} {
  if (!input.reason.trim()) {
    throw new Error('يجب تحديد سبب حركة المخزون؛ لا يسمح بتعديل المخزون دون توثيق.');
  }
  if (!Number.isFinite(input.quantityDelta) || input.quantityDelta === 0) {
    throw new Error('كمية حركة المخزون يجب أن تكون قيمة صحيحة غير صفرية.');
  }

  const nowIso = input.occurredAt ?? new Date().toISOString();
  const previousQty = input.existingLevel?.quantity ?? 0;
  const newQty = previousQty + input.quantityDelta;

  if (newQty < 0 && !input.allowNegativeStock) {
    throw new Error(
      `الرصيد المخزني غير كافٍ للمنتج (${input.productName}). المتاح: ${previousQty}، المطلوب خصمه: ${Math.abs(input.quantityDelta)}.`,
    );
  }

  const levelId = buildStockLevelId(input.warehouseId, input.productId, input.variantId);
  const nextLevel: StockLevel = {
    id: levelId,
    orgId: input.orgId,
    createdBy: input.existingLevel?.createdBy ?? input.employeeId,
    storeId: input.storeId,
    branchId: input.branchId,
    warehouseId: input.warehouseId,
    productId: input.productId,
    ...(input.variantId ? { variantId: input.variantId } : {}),
    quantity: newQty,
    reservedQuantity: input.existingLevel?.reservedQuantity ?? 0,
  };

  const movement: StockMovement = {
    id: input.movementId,
    orgId: input.orgId,
    createdBy: input.employeeId,
    storeId: input.storeId,
    branchId: input.branchId,
    warehouseId: input.warehouseId,
    ...(input.destinationWarehouseId ? { destinationWarehouseId: input.destinationWarehouseId } : {}),
    productId: input.productId,
    ...(input.variantId ? { variantId: input.variantId } : {}),
    productName: input.productName,
    quantityDelta: input.quantityDelta,
    previousQty,
    newQty,
    movementType: input.movementType,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    ...(input.referenceId ? { referenceId: input.referenceId } : {}),
    reason: input.reason.trim(),
    occurredAt: nowIso,
  };

  return { nextLevel, movement };
}

export function computeSlowMovingProducts(params: {
  products: Product[];
  stockLevels: StockLevel[];
  sales: Sale[];
  daysThreshold?: number;
  nowMs?: number;
}): Array<{ productId: string; name: string; currentQty: number; lastSoldAt: string | null }> {
  const days = params.daysThreshold ?? 30;
  const now = params.nowMs ?? Date.now();
  const cutoff = now - days * 24 * 60 * 60 * 1000;

  const qtyMap = new Map<string, number>();
  for (const l of params.stockLevels) {
    qtyMap.set(l.productId, (qtyMap.get(l.productId) ?? 0) + l.quantity);
  }

  const lastSaleMap = new Map<string, string>();
  for (const s of params.sales) {
    if (s.status === 'voided') continue;
    for (const item of s.items) {
      const prev = lastSaleMap.get(item.productId);
      if (!prev || s.soldAt > prev) {
        lastSaleMap.set(item.productId, s.soldAt);
      }
    }
  }

  return params.products
    .filter((p) => p.isActive && (qtyMap.get(p.id) ?? 0) > 0)
    .map((p) => ({
      productId: p.id,
      name: p.name,
      currentQty: qtyMap.get(p.id) ?? 0,
      lastSoldAt: lastSaleMap.get(p.id) ?? null,
    }))
    .filter((row) => !row.lastSoldAt || Date.parse(row.lastSoldAt) < cutoff);
}

export function computeExpiringProducts(params: {
  products: Product[];
  stockLevels: StockLevel[];
  withinDays?: number;
  nowMs?: number;
}): Array<{ productId: string; name: string; expiryDate: string; daysRemaining: number; qty: number }> {
  const withinDays = params.withinDays ?? 30;
  const now = params.nowMs ?? Date.now();
  const qtyMap = new Map<string, number>();
  for (const l of params.stockLevels) {
    qtyMap.set(l.productId, (qtyMap.get(l.productId) ?? 0) + l.quantity);
  }

  const results: Array<{ productId: string; name: string; expiryDate: string; daysRemaining: number; qty: number }> = [];
  for (const p of params.products) {
    if (!p.isActive || !p.expiryDate) continue;
    const expMs = Date.parse(p.expiryDate);
    if (Number.isNaN(expMs)) continue;
    const daysRemaining = Math.ceil((expMs - now) / (24 * 60 * 60 * 1000));
    if (daysRemaining <= withinDays) {
      results.push({
        productId: p.id,
        name: p.name,
        expiryDate: p.expiryDate,
        daysRemaining,
        qty: qtyMap.get(p.id) ?? 0,
      });
    }
  }
  return results.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export function parseProductsCsv(csvText: string): Array<{
  name: string;
  sku: string;
  barcode: string;
  purchaseCost: number;
  retailPrice: number;
  wholesalePrice: number;
  minStock: number;
  unit: string;
}> {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const rows: Array<{
    name: string;
    sku: string;
    barcode: string;
    purchaseCost: number;
    retailPrice: number;
    wholesalePrice: number;
    minStock: number;
    unit: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (!cols[0]) continue;
    rows.push({
      name: cols[0],
      sku: cols[1] || `SKU-${Date.now()}-${i}`,
      barcode: cols[2] || '',
      purchaseCost: Math.max(0, Number(cols[3]) || 0),
      retailPrice: Math.max(0, Number(cols[4]) || 0),
      wholesalePrice: Math.max(0, Number(cols[5]) || Number(cols[4]) || 0),
      minStock: Math.max(0, Number(cols[6]) || 5),
      unit: cols[7] || 'قطعة',
    });
  }
  return rows;
}

export function getUnitPrice(
  product: Product,
  variant: ProductVariant | undefined,
  mode: 'retail' | 'wholesale',
): number {
  if (variant) {
    return mode === 'wholesale' ? variant.wholesalePrice : variant.retailPrice;
  }
  return mode === 'wholesale' ? product.wholesalePrice : product.retailPrice;
}

export function getUnitCost(product: Product, variant?: ProductVariant): number {
  return variant ? variant.purchaseCost : product.purchaseCost;
}
