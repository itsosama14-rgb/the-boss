import type {
  CashSession,
  Customer,
  FinancialAccount,
  PaymentRecord,
  Product,
  ProductVariant,
  ReturnRecord,
  Sale,
  SaleItem,
  SalePaymentSplit,
  StockLevel,
  StockMovement,
} from '../types/manager';
import { applyStockMovement, buildStockLevelId, getUnitCost, getUnitPrice } from './inventoryLogic';

export interface PosCartLine {
  product: Product;
  variant?: ProductVariant;
  quantity: number;
  discountPercent?: number;
}

export interface AtomicCheckoutInput {
  saleId: string;
  invoiceNumber: string;
  idempotencyKey: string;
  existingIdempotencyKeys: Set<string>;
  orgId: string;
  storeId: string;
  branchId: string;
  warehouseId: string;
  deviceId: string;
  employeeId: string;
  employeeName: string;
  maxDiscountPercent: number;
  allowNegativeStock: boolean;
  pricingMode: 'retail' | 'wholesale';
  currency: string;
  exchangeRateToBase: number;
  baseCurrency: string;
  cart: PosCartLine[];
  invoiceDiscountPercent: number;
  payments: SalePaymentSplit[];
  customer?: Customer;
  cashSession?: CashSession;
  cashAccount?: FinancialAccount;
  bankAccount?: FinancialAccount;
  stockLevelsMap: Map<string, StockLevel>;
  soldAt?: string;
}

export interface AtomicCheckoutResult {
  sale: Sale;
  updatedLevels: StockLevel[];
  movements: StockMovement[];
  paymentRecords: PaymentRecord[];
  updatedCustomer?: Customer;
  updatedCashSession?: CashSession;
  updatedAccounts: FinancialAccount[];
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function buildAtomicSaleBundle(input: AtomicCheckoutInput): AtomicCheckoutResult {
  if (!input.idempotencyKey.trim()) {
    throw new Error('مفتاح منع التكرار مفقود.');
  }
  if (input.existingIdempotencyKeys.has(input.idempotencyKey)) {
    throw new Error('تم تسجيل هذه الفاتورة مسبقاً (منع الإرسال المكرر).');
  }
  if (!input.cart || input.cart.length === 0) {
    throw new Error('سلة المبيعات فارغة.');
  }
  if (input.invoiceDiscountPercent < 0 || input.invoiceDiscountPercent > input.maxDiscountPercent) {
    throw new Error(`نسبة الخصم تتجاوز الحد المسموح لك (${input.maxDiscountPercent}%).`);
  }
  if (input.exchangeRateToBase <= 0) {
    throw new Error('سعر الصرف غير صالح.');
  }

  const nowIso = input.soldAt ?? new Date().toISOString();
  const workingLevels = new Map<string, StockLevel>(input.stockLevelsMap);
  const updatedLevels: StockLevel[] = [];
  const movements: StockMovement[] = [];
  const saleItems: SaleItem[] = [];

  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let cogsBase = 0;

  for (let idx = 0; idx < input.cart.length; idx++) {
    const line = input.cart[idx];
    if (line.quantity <= 0) {
      throw new Error(`كمية غير صالحة للمنتج (${line.product.name}).`);
    }

    const lineDiscPct = line.discountPercent ?? 0;
    if (lineDiscPct < 0 || lineDiscPct > input.maxDiscountPercent) {
      throw new Error(`خصم الصنف (${line.product.name}) يتجاوز الحد المسموح (${input.maxDiscountPercent}%).`);
    }

    const unitPrice = getUnitPrice(line.product, line.variant, input.pricingMode);
    const unitCost = getUnitCost(line.product, line.variant);
    const lineGross = unitPrice * line.quantity;
    const combinedDiscPct = Math.min(100, lineDiscPct + input.invoiceDiscountPercent);
    const lineDiscount = roundMoney((lineGross * combinedDiscPct) / 100);
    const taxableBase = Math.max(0, lineGross - lineDiscount);
    const lineTax = roundMoney((taxableBase * (line.product.taxRate || 0)) / 100);
    const lineTotal = roundMoney(taxableBase + lineTax);

    subtotal = roundMoney(subtotal + lineGross);
    discountTotal = roundMoney(discountTotal + lineDiscount);
    taxTotal = roundMoney(taxTotal + lineTax);
    cogsBase = roundMoney(cogsBase + unitCost * line.quantity);

    const displayName = line.variant
      ? `${line.product.name} (${line.variant.name})`
      : line.product.name;

    saleItems.push({
      productId: line.product.id,
      ...(line.variant ? { variantId: line.variant.id } : {}),
      productName: displayName,
      sku: line.variant?.sku ?? line.product.sku,
      quantity: line.quantity,
      unitPrice,
      unitCost,
      discountAmount: lineDiscount,
      taxAmount: lineTax,
      lineTotal,
    });

    const levelId = buildStockLevelId(input.warehouseId, line.product.id, line.variant?.id);
    const currentLevel = workingLevels.get(levelId);
    const { nextLevel, movement } = applyStockMovement({
      orgId: input.orgId,
      storeId: input.storeId,
      branchId: input.branchId,
      warehouseId: input.warehouseId,
      productId: line.product.id,
      variantId: line.variant?.id,
      productName: displayName,
      quantityDelta: -line.quantity,
      movementType: 'sale',
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      referenceId: input.saleId,
      reason: `بيع فاتورة رقم ${input.invoiceNumber}`,
      allowNegativeStock: input.allowNegativeStock,
      existingLevel: currentLevel,
      movementId: `mov_${input.saleId}_${idx}`,
      occurredAt: nowIso,
    });

    workingLevels.set(levelId, nextLevel);
    updatedLevels.push(nextLevel);
    movements.push(movement);
  }

  const totalAmount = roundMoney(subtotal - discountTotal + taxTotal);
  const totalBase = roundMoney(totalAmount * input.exchangeRateToBase);

  const nonCreditPaid = roundMoney(
    input.payments
      .filter((p) => p.methodType !== 'credit')
      .reduce((sum, p) => sum + Math.max(0, p.amount), 0),
  );
  const explicitCredit = roundMoney(
    input.payments
      .filter((p) => p.methodType === 'credit')
      .reduce((sum, p) => sum + Math.max(0, p.amount), 0),
  );

  if (nonCreditPaid > totalAmount + 0.01) {
    throw new Error('مجموع المدفوعات النقدية والبنكية أكبر من إجمالي الفاتورة.');
  }

  const debtAmount = roundMoney(Math.max(explicitCredit, totalAmount - nonCreditPaid));

  if (debtAmount > 0 && !input.customer) {
    throw new Error('يجب اختيار عميل لتسجيل المبلغ المتبقي كذمة / دفع آجل.');
  }

  if (debtAmount > 0 && input.customer) {
    const nextDebt = input.customer.debtBalance + debtAmount * input.exchangeRateToBase;
    if (input.customer.creditLimit > 0 && nextDebt > input.customer.creditLimit) {
      throw new Error(
        `المبلغ الآجل يتجاوز الحد الائتماني المسموح للعميل (${input.customer.creditLimit}).`,
      );
    }
  }

  const cashPaid = roundMoney(
    input.payments
      .filter((p) => p.methodType === 'cash')
      .reduce((sum, p) => sum + Math.max(0, p.amount), 0),
  );

  if (cashPaid > 0 && (!input.cashSession || input.cashSession.status !== 'open')) {
    throw new Error('يجب فتح وردية صندوق (Cash Session) قبل قبول الدفع النقدي.');
  }

  const sale: Sale = {
    id: input.saleId,
    orgId: input.orgId,
    createdBy: input.employeeId,
    invoiceNumber: input.invoiceNumber,
    idempotencyKey: input.idempotencyKey,
    storeId: input.storeId,
    branchId: input.branchId,
    warehouseId: input.warehouseId,
    deviceId: input.deviceId,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    ...(input.customer ? { customerId: input.customer.id, customerName: input.customer.name } : {}),
    ...(input.cashSession ? { cashSessionId: input.cashSession.id } : {}),
    pricingMode: input.pricingMode,
    currency: input.currency,
    exchangeRate: input.exchangeRateToBase,
    baseCurrency: input.baseCurrency,
    subtotal,
    discountTotal,
    taxTotal,
    totalAmount,
    totalBase,
    cogsBase,
    paidAmount: nonCreditPaid,
    debtAmount,
    payments: input.payments,
    items: saleItems,
    status: 'completed',
    syncStatus: 'synced',
    soldAt: nowIso,
  };

  const paymentRecords: PaymentRecord[] = input.payments
    .filter((p) => p.methodType !== 'credit' && p.amount > 0)
    .map((p, idx) => {
      const accId =
        p.methodType === 'cash'
          ? input.cashAccount?.id ?? 'cash-default'
          : input.bankAccount?.id ?? 'bank-default';
      const isNonCash = p.methodType !== 'cash';
      const isPending = Boolean(isNonCash && p.pendingVerification);
      return {
        id: `pay_${input.saleId}_${idx}`,
        orgId: input.orgId,
        createdBy: input.employeeId,
        direction: 'sale_payment',
        ...(input.customer ? { partyId: input.customer.id, partyName: input.customer.name } : {}),
        referenceId: input.saleId,
        storeId: input.storeId,
        branchId: input.branchId,
        accountId: accId,
        methodType: p.methodType,
        methodName: p.methodName,
        currency: input.currency,
        exchangeRate: input.exchangeRateToBase,
        baseCurrency: input.baseCurrency,
        amount: p.amount,
        amountBase: roundMoney(p.amount * input.exchangeRateToBase),
        ...(p.receiptUrl ? { receiptUrl: p.receiptUrl } : {}),
        ...(p.transferReference ? { transferReference: p.transferReference } : {}),
        ...(p.providerName ? { providerName: p.providerName } : {}),
        ...(isNonCash
          ? {
              transferStatus: isPending ? 'pending_verification' : 'confirmed',
              accountCredited: !isPending,
            }
          : {
              transferStatus: 'confirmed',
              accountCredited: true,
            }),
        employeeId: input.employeeId,
        employeeName: input.employeeName,
        notes: `دفعة فاتورة رقم ${input.invoiceNumber}`,
        paidAt: nowIso,
      };
    });

  let updatedCustomer: Customer | undefined;
  if (input.customer) {
    updatedCustomer = {
      ...input.customer,
      debtBalance: roundMoney(input.customer.debtBalance + debtAmount * input.exchangeRateToBase),
      totalPurchases: roundMoney(input.customer.totalPurchases + totalBase),
      loyaltyPoints: input.customer.loyaltyPoints + Math.floor(totalBase / 10),
    };
  }

  let updatedCashSession: CashSession | undefined;
  if (input.cashSession && cashPaid > 0) {
    const cashBase = roundMoney(cashPaid * input.exchangeRateToBase);
    updatedCashSession = {
      ...input.cashSession,
      cashSalesTotal: roundMoney(input.cashSession.cashSalesTotal + cashBase),
      expectedClosingBalance: roundMoney(input.cashSession.expectedClosingBalance + cashBase),
    };
  }

  const updatedAccounts: FinancialAccount[] = [];
  if (input.cashAccount && cashPaid > 0) {
    updatedAccounts.push({
      ...input.cashAccount,
      balance: roundMoney(input.cashAccount.balance + cashPaid * input.exchangeRateToBase),
    });
  }
  const confirmedNonCashBankPaid = roundMoney(
    input.payments
      .filter((p) => p.methodType !== 'credit' && p.methodType !== 'cash' && !p.pendingVerification)
      .reduce((sum, p) => sum + Math.max(0, p.amount), 0),
  );
  if (input.bankAccount && confirmedNonCashBankPaid > 0) {
    updatedAccounts.push({
      ...input.bankAccount,
      balance: roundMoney(input.bankAccount.balance + confirmedNonCashBankPaid * input.exchangeRateToBase),
    });
  }

  return {
    sale,
    updatedLevels,
    movements,
    paymentRecords,
    updatedCustomer,
    updatedCashSession,
    updatedAccounts,
  };
}

export function buildSaleReturnBundle(params: {
  returnId: string;
  returnNumber: string;
  sale: Sale;
  returnItems: Array<{ productId: string; variantId?: string; quantity: number }>;
  refundMethod: 'cash' | 'debt_credit' | 'bank';
  reason: string;
  employeeId: string;
  employeeName: string;
  stockLevelsMap: Map<string, StockLevel>;
  customer?: Customer;
  cashSession?: CashSession;
  returnedAt?: string;
}): {
  returnRecord: ReturnRecord;
  updatedSale: Sale;
  updatedLevels: StockLevel[];
  movements: StockMovement[];
  updatedCustomer?: Customer;
  updatedCashSession?: CashSession;
} {
  if (!params.reason.trim()) {
    throw new Error('يجب إدخال سبب المرتجع.');
  }
  if (params.sale.status === 'voided' || params.sale.status === 'returned') {
    throw new Error('تم إرجاع هذه الفاتورة بالكامل أو إلغاؤها مسبقاً.');
  }

  const nowIso = params.returnedAt ?? new Date().toISOString();
  const workingLevels = new Map<string, StockLevel>(params.stockLevelsMap);
  const updatedLevels: StockLevel[] = [];
  const movements: StockMovement[] = [];
  const itemsOut: ReturnRecord['items'] = [];

  let totalRefund = 0;

  for (let i = 0; i < params.returnItems.length; i++) {
    const req = params.returnItems[i];
    if (req.quantity <= 0) continue;

    const orig = params.sale.items.find(
      (it) => it.productId === req.productId && (it.variantId ?? '') === (req.variantId ?? ''),
    );
    if (!orig) {
      throw new Error('الصنف غير موجود في الفاتورة الأصلية.');
    }
    if (req.quantity > orig.quantity) {
      throw new Error(`الكمية المرتجعة لـ (${orig.productName}) تتجاوز الكمية المباعة.`);
    }

    const unitNet = orig.lineTotal / orig.quantity;
    const lineTotal = roundMoney(unitNet * req.quantity);
    totalRefund = roundMoney(totalRefund + lineTotal);

    itemsOut.push({
      productId: orig.productId,
      ...(orig.variantId ? { variantId: orig.variantId } : {}),
      productName: orig.productName,
      quantity: req.quantity,
      unitAmount: roundMoney(unitNet),
      unitCost: orig.unitCost,
      lineTotal,
    });

    const levelId = buildStockLevelId(params.sale.warehouseId, orig.productId, orig.variantId);
    const { nextLevel, movement } = applyStockMovement({
      orgId: params.sale.orgId,
      storeId: params.sale.storeId,
      branchId: params.sale.branchId,
      warehouseId: params.sale.warehouseId,
      productId: orig.productId,
      variantId: orig.variantId,
      productName: orig.productName,
      quantityDelta: req.quantity,
      movementType: 'return',
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      referenceId: params.returnId,
      reason: `مرتجع فاتورة ${params.sale.invoiceNumber}: ${params.reason}`,
      existingLevel: workingLevels.get(levelId),
      movementId: `mov_ret_${params.returnId}_${i}`,
      occurredAt: nowIso,
    });

    workingLevels.set(levelId, nextLevel);
    updatedLevels.push(nextLevel);
    movements.push(movement);
  }

  if (itemsOut.length === 0) {
    throw new Error('يرجى تحديد كمية واحدة على الأقل للإرجاع.');
  }

  const totalBase = roundMoney(totalRefund * params.sale.exchangeRate);

  const returnRecord: ReturnRecord = {
    id: params.returnId,
    orgId: params.sale.orgId,
    createdBy: params.employeeId,
    returnNumber: params.returnNumber,
    type: 'sale_return',
    referenceId: params.sale.id,
    referenceNumber: params.sale.invoiceNumber,
    storeId: params.sale.storeId,
    branchId: params.sale.branchId,
    warehouseId: params.sale.warehouseId,
    ...(params.sale.customerId ? { customerId: params.sale.customerId } : {}),
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    currency: params.sale.currency,
    exchangeRate: params.sale.exchangeRate,
    baseCurrency: params.sale.baseCurrency,
    totalRefund,
    totalBase,
    refundMethod: params.refundMethod,
    reason: params.reason.trim(),
    items: itemsOut,
    returnedAt: nowIso,
  };

  const fullReturn = totalRefund >= params.sale.totalAmount - 0.05;
  const updatedSale: Sale = {
    ...params.sale,
    status: fullReturn ? 'returned' : 'partial_return',
  };

  let updatedCustomer: Customer | undefined;
  if (params.customer && params.refundMethod === 'debt_credit') {
    updatedCustomer = {
      ...params.customer,
      debtBalance: roundMoney(Math.max(0, params.customer.debtBalance - totalBase)),
    };
  }

  let updatedCashSession: CashSession | undefined;
  if (params.cashSession && params.refundMethod === 'cash') {
    updatedCashSession = {
      ...params.cashSession,
      refundsTotal: roundMoney(params.cashSession.refundsTotal + totalBase),
      expectedClosingBalance: roundMoney(params.cashSession.expectedClosingBalance - totalBase),
    };
  }

  return {
    returnRecord,
    updatedSale,
    updatedLevels,
    movements,
    updatedCustomer,
    updatedCashSession,
  };
}
