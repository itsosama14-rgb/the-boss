import type {
  CashSession,
  Customer,
  ExpenseRecord,
  FinancialAccount,
  PaymentRecord,
  Purchase,
  ReturnRecord,
  Sale,
  StockLevel,
  StockMovement,
  Supplier,
} from '../types/manager';
import { applyStockMovement, buildStockLevelId } from './inventoryLogic';
import { roundMoney } from './posLogic';

export interface FinancialSummary {
  totalSales: number;
  discountsTotal: number;
  returnsTotal: number;
  netSales: number;
  cashReceived: number;
  outstandingReceivables: number;
  supplierPayables: number;
  costOfGoodsSold: number;
  operatingExpenses: number;
  grossProfit: number;
  netProfit: number;
  purchasesTotal: number;
}

export function computeFinancialSummary(params: {
  sales: Sale[];
  returns: ReturnRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  startMs?: number;
  endMs?: number;
}): FinancialSummary {
  const inRange = (iso: string) => {
    const t = Date.parse(iso);
    if (params.startMs !== undefined && t < params.startMs) return false;
    if (params.endMs !== undefined && t > params.endMs) return false;
    return true;
  };

  const validSales = params.sales.filter((s) => s.status !== 'voided' && inRange(s.soldAt));
  const saleReturns = params.returns.filter((r) => r.type === 'sale_return' && inRange(r.returnedAt));
  const validExpenses = params.expenses.filter((e) => inRange(e.spentAt));
  const validPurchases = params.purchases.filter((p) => p.status !== 'returned' && inRange(p.purchasedAt));
  const incomingPayments = params.payments.filter(
    (p) =>
      (p.direction === 'sale_payment' || p.direction === 'customer_receipt') &&
      p.transferStatus !== 'rejected' &&
      inRange(p.paidAt),
  );

  const totalSales = roundMoney(validSales.reduce((sum, s) => sum + s.totalBase, 0));
  const discountsTotal = roundMoney(
    validSales.reduce((sum, s) => sum + s.discountTotal * s.exchangeRate, 0),
  );
  const returnsTotal = roundMoney(saleReturns.reduce((sum, r) => sum + r.totalBase, 0));
  const netSales = roundMoney(Math.max(0, totalSales - returnsTotal));

  const cashReceived = roundMoney(incomingPayments.reduce((sum, p) => sum + p.amountBase, 0));
  const outstandingReceivables = roundMoney(
    params.customers.reduce((sum, c) => sum + Math.max(0, c.debtBalance), 0),
  );
  const supplierPayables = roundMoney(
    params.suppliers.reduce((sum, s) => sum + Math.max(0, s.balance), 0),
  );

  const grossCogs = validSales.reduce((sum, s) => sum + s.cogsBase, 0);
  const returnedCogs = saleReturns.reduce(
    (sum, r) => sum + r.items.reduce((isum, i) => isum + i.unitCost * i.quantity, 0),
    0,
  );
  const costOfGoodsSold = roundMoney(Math.max(0, grossCogs - returnedCogs));

  const operatingExpenses = roundMoney(validExpenses.reduce((sum, e) => sum + e.amountBase, 0));
  const grossProfit = roundMoney(netSales - costOfGoodsSold);
  const netProfit = roundMoney(grossProfit - operatingExpenses);
  const purchasesTotal = roundMoney(validPurchases.reduce((sum, p) => sum + p.totalBase, 0));

  return {
    totalSales,
    discountsTotal,
    returnsTotal,
    netSales,
    cashReceived,
    outstandingReceivables,
    supplierPayables,
    costOfGoodsSold,
    operatingExpenses,
    grossProfit,
    netProfit,
    purchasesTotal,
  };
}

export function convertCurrencyPreservingHistory(amount: number, rateToBase: number): number {
  if (rateToBase <= 0 || !Number.isFinite(rateToBase)) {
    throw new Error('سعر الصرف يجب أن يكون أكبر من صفر.');
  }
  return roundMoney(amount * rateToBase);
}

export function receivePurchaseGoods(params: {
  purchase: Purchase;
  deliveries: Array<{ productId: string; variantId?: string; receivedNow: number }>;
  employeeId: string;
  employeeName: string;
  stockLevelsMap: Map<string, StockLevel>;
  receivedAt?: string;
}): {
  updatedPurchase: Purchase;
  updatedLevels: StockLevel[];
  movements: StockMovement[];
} {
  const nowIso = params.receivedAt ?? new Date().toISOString();
  const workingLevels = new Map(params.stockLevelsMap);
  const updatedLevels: StockLevel[] = [];
  const movements: StockMovement[] = [];

  const updatedItems = params.purchase.items.map((item, idx) => {
    const match = params.deliveries.find(
      (d) => d.productId === item.productId && (d.variantId ?? '') === (item.variantId ?? ''),
    );
    const addQty = match ? Math.max(0, match.receivedNow) : 0;
    if (addQty <= 0) return item;

    if (item.receivedQty + addQty > item.orderedQty) {
      throw new Error(`الكمية المستلمة للصنف (${item.productName}) تتجاوز الكمية المطلوبة.`);
    }

    const levelId = buildStockLevelId(params.purchase.warehouseId, item.productId, item.variantId);
    const { nextLevel, movement } = applyStockMovement({
      orgId: params.purchase.orgId,
      storeId: params.purchase.storeId,
      branchId: params.purchase.branchId,
      warehouseId: params.purchase.warehouseId,
      productId: item.productId,
      variantId: item.variantId,
      productName: item.productName,
      quantityDelta: addQty,
      movementType: 'purchase_receive',
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      referenceId: params.purchase.id,
      reason: `استلام بضاعة فاتورة شراء ${params.purchase.invoiceNumber}`,
      existingLevel: workingLevels.get(levelId),
      movementId: `mov_pur_${params.purchase.id}_${Date.now()}_${idx}`,
      occurredAt: nowIso,
    });

    workingLevels.set(levelId, nextLevel);
    updatedLevels.push(nextLevel);
    movements.push(movement);

    return {
      ...item,
      receivedQty: item.receivedQty + addQty,
    };
  });

  if (movements.length === 0) {
    throw new Error('لم يتم تحديد أي كميات للاستلام.');
  }

  const allReceived = updatedItems.every((i) => i.receivedQty >= i.orderedQty);
  const someReceived = updatedItems.some((i) => i.receivedQty > 0);
  const nextStatus: Purchase['status'] = allReceived
    ? 'received'
    : someReceived
      ? 'partial'
      : params.purchase.status;

  return {
    updatedPurchase: {
      ...params.purchase,
      items: updatedItems,
      status: nextStatus,
    },
    updatedLevels,
    movements,
  };
}

export function closeCashSession(params: {
  session: CashSession;
  actualClosingBalance: number;
  notes?: string;
  closedAt?: string;
}): CashSession {
  if (params.session.status === 'closed') {
    throw new Error('تم إغلاق هذه الوردية مسبقاً.');
  }
  const actual = roundMoney(params.actualClosingBalance);
  if (actual < 0) {
    throw new Error('الرصيد الفعلي عند الإغلاق لا يمكن أن يكون سالباً.');
  }
  const difference = roundMoney(actual - params.session.expectedClosingBalance);
  return {
    ...params.session,
    status: 'closed',
    closedAt: params.closedAt ?? new Date().toISOString(),
    actualClosingBalance: actual,
    difference,
    notes: params.notes?.trim() || params.session.notes,
  };
}

export function applyAccountExpense(params: {
  account: FinancialAccount;
  amountBase: number;
  cashSession?: CashSession;
}): { updatedAccount: FinancialAccount; updatedSession?: CashSession } {
  const updatedAccount: FinancialAccount = {
    ...params.account,
    balance: roundMoney(params.account.balance - params.amountBase),
  };
  let updatedSession: CashSession | undefined;
  if (params.cashSession && params.cashSession.status === 'open' && params.account.type === 'cash') {
    updatedSession = {
      ...params.cashSession,
      cashExpensesTotal: roundMoney(params.cashSession.cashExpensesTotal + params.amountBase),
      expectedClosingBalance: roundMoney(params.cashSession.expectedClosingBalance - params.amountBase),
    };
  }
  return { updatedAccount, updatedSession };
}

/**
 * Confirms or rejects a bank/wallet transfer payment and updates the linked FinancialAccount
 * safely without double-crediting or double-debiting balances.
 */
export function verifyTransferPaymentRecord(params: {
  payment: PaymentRecord;
  decision: 'confirmed' | 'rejected';
  account?: FinancialAccount;
  actorName: string;
  verifiedAt?: string;
}): {
  updatedPayment: PaymentRecord;
  updatedAccount?: FinancialAccount;
} {
  const nowIso = params.verifiedAt ?? new Date().toISOString();
  const isIncoming =
    params.payment.direction === 'sale_payment' || params.payment.direction === 'customer_receipt';
  const sign = isIncoming ? 1 : -1;

  let updatedAccount = params.account;
  let nextCredited = Boolean(params.payment.accountCredited);

  if (params.decision === 'confirmed' && !nextCredited && params.account) {
    updatedAccount = {
      ...params.account,
      balance: roundMoney(params.account.balance + sign * params.payment.amountBase),
    };
    nextCredited = true;
  } else if (params.decision === 'rejected' && nextCredited && params.account) {
    updatedAccount = {
      ...params.account,
      balance: roundMoney(params.account.balance - sign * params.payment.amountBase),
    };
    nextCredited = false;
  }

  return {
    updatedPayment: {
      ...params.payment,
      transferStatus: params.decision,
      accountCredited: nextCredited,
      verifiedAt: nowIso,
      verifiedBy: params.actorName,
    },
    updatedAccount,
  };
}
