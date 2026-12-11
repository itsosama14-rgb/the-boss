import type {
  Branch,
  CashSession,
  Customer,
  ExpenseRecord,
  NotificationItem,
  Product,
  ProductVariant,
  ReturnRecord,
  Sale,
  StockLevel,
  Store,
  Supplier,
  SyncQueueItem,
} from '../types/manager';

export type DateFilterPreset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export interface DashboardFilter {
  preset: DateFilterPreset;
  customStart?: string;
  customEnd?: string;
  storeId?: string;
  branchId?: string;
  targetCurrency?: string;
  exchangeRateToTarget?: number;
}

export interface ExecutiveDashboardData {
  todaySales: number;
  monthlySales: number;
  filteredSales: number;
  filteredInvoicesCount: number;
  grossProfit: number;
  netProfit: number;
  totalExpenses: number;
  inventoryValue: number;
  customerReceivables: number;
  supplierLiabilities: number;
  activeStoresCount: number;
  activeBranchesCount: number;
  pendingTransactionsCount: number;
  salesDeltaPct: number | null;
  profitDeltaPct: number | null;
  expensesDeltaPct: number | null;
  inventoryHealthPct: number;
  collectionRatePct: number;
  activeProductsCount: number;
  paymentBreakdown: Array<{ methodName: string; amount: number; pct: number }>;
  salesTrend: Array<{ date: string; sales: number; profit: number }>;
  branchComparison: Array<{ branchId: string; branchName: string; sales: number; invoicesCount: number }>;
  bestSellingProducts: Array<{ productId: string; name: string; qtySold: number; revenue: number }>;
  lowStockAlerts: Array<{ productId: string; name: string; currentQty: number; minStock: number }>;
  recentInvoices: Sale[];
  cashDifferences: Array<{ sessionId: string; cashierName: string; difference: number; closedAt?: string }>;
  unreadNotifications: NotificationItem[];
}

function toDayKey(iso: string): string {
  return iso.slice(0, 10);
}

export function getDateRangeBounds(
  preset: DateFilterPreset,
  now: Date = new Date(),
  customStart?: string,
  customEnd?: string,
): { startMs: number; endMs: number } {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

  if (preset === 'today') {
    return { startMs: startOfToday, endMs: endOfToday };
  }
  if (preset === 'yesterday') {
    return { startMs: startOfToday - 24 * 60 * 60 * 1000, endMs: startOfToday - 1 };
  }
  if (preset === 'week') {
    return { startMs: startOfToday - 6 * 24 * 60 * 60 * 1000, endMs: endOfToday };
  }
  if (preset === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return { startMs: startOfMonth, endMs: endOfToday };
  }
  const s = customStart ? Date.parse(customStart) : startOfToday;
  const e = customEnd ? Date.parse(customEnd) + (24 * 60 * 60 * 1000 - 1) : endOfToday;
  return {
    startMs: Number.isNaN(s) ? startOfToday : s,
    endMs: Number.isNaN(e) ? endOfToday : e,
  };
}

function computeDeltaPct(current: number, previous: number, allowNegativeDenominator = false): number | null {
  const denom = allowNegativeDenominator ? Math.abs(previous) : previous;
  if (denom <= 0) return null;
  return Math.round(((current - previous) / denom) * 1000) / 10;
}

export function computeExecutiveDashboard(params: {
  stores: Store[];
  branches: Branch[];
  products: Product[];
  variants: ProductVariant[];
  stockLevels: StockLevel[];
  sales: Sale[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  customers: Customer[];
  suppliers: Supplier[];
  cashSessions: CashSession[];
  notifications: NotificationItem[];
  syncQueue: SyncQueueItem[];
  filter: DashboardFilter;
  now?: Date;
}): ExecutiveDashboardData {
  const now = params.now ?? new Date();
  const rate =
    params.filter.exchangeRateToTarget && params.filter.exchangeRateToTarget > 0
      ? params.filter.exchangeRateToTarget
      : 1;

  const storeFilter = params.filter.storeId;
  const branchFilter = params.filter.branchId;

  const matchScope = (storeId?: string, branchId?: string) => {
    if (storeFilter && storeId !== storeFilter) return false;
    if (branchFilter && branchId !== branchFilter) return false;
    return true;
  };

  const todayBounds = getDateRangeBounds('today', now);
  const monthBounds = getDateRangeBounds('month', now);
  const activeBounds = getDateRangeBounds(
    params.filter.preset,
    now,
    params.filter.customStart,
    params.filter.customEnd,
  );
  const activeDurationMs = Math.max(24 * 60 * 60 * 1000, activeBounds.endMs - activeBounds.startMs + 1);
  const prevBounds = {
    startMs: activeBounds.startMs - activeDurationMs,
    endMs: activeBounds.startMs - 1,
  };

  const validSales = params.sales.filter((s) => s.status !== 'voided' && matchScope(s.storeId, s.branchId));
  const validReturns = params.returns.filter(
    (r) => r.type === 'sale_return' && matchScope(r.storeId, r.branchId),
  );
  const validExpenses = params.expenses.filter((e) => matchScope(e.storeId, e.branchId));

  const computePeriodMetrics = (startMs: number, endMs: number) => {
    const periodSales = validSales.filter((s) => {
      const t = Date.parse(s.soldAt);
      return t >= startMs && t <= endMs;
    });
    const periodReturns = validReturns.filter((r) => {
      const t = Date.parse(r.returnedAt);
      return t >= startMs && t <= endMs;
    });
    const grossSales = periodSales.reduce((sum, s) => sum + s.totalBase, 0);
    const returnsTotal = periodReturns.reduce((sum, r) => sum + r.totalBase, 0);
    const salesTotal = Math.max(0, grossSales - returnsTotal) * rate;

    const grossCogs = periodSales.reduce((sum, s) => sum + s.cogsBase, 0);
    const returnedCogs = periodReturns.reduce(
      (sum, r) => sum + r.items.reduce((isum, i) => isum + i.unitCost * i.quantity, 0),
      0,
    );
    const netCogs = Math.max(0, grossCogs - returnedCogs) * rate;

    const periodExpenses =
      validExpenses
        .filter((e) => {
          const t = Date.parse(e.spentAt);
          return t >= startMs && t <= endMs;
        })
        .reduce((sum, e) => sum + e.amountBase, 0) * rate;

    const grossProfit = salesTotal - netCogs;
    const netProfit = grossProfit - periodExpenses;
    return { periodSales, salesTotal, grossProfit, netProfit, periodExpenses };
  };

  const todaySales = computePeriodMetrics(todayBounds.startMs, todayBounds.endMs).salesTotal;
  const monthlySales = computePeriodMetrics(monthBounds.startMs, monthBounds.endMs).salesTotal;

  const currentPeriod = computePeriodMetrics(activeBounds.startMs, activeBounds.endMs);
  const prevPeriod = computePeriodMetrics(prevBounds.startMs, prevBounds.endMs);

  const filteredSalesRecords = currentPeriod.periodSales;
  const filteredSales = currentPeriod.salesTotal;
  const grossProfit = currentPeriod.grossProfit;
  const netProfit = currentPeriod.netProfit;
  const totalExpenses = currentPeriod.periodExpenses;

  const salesDeltaPct = computeDeltaPct(filteredSales, prevPeriod.salesTotal);
  const profitDeltaPct = computeDeltaPct(netProfit, prevPeriod.netProfit, true);
  const expensesDeltaPct = computeDeltaPct(totalExpenses, prevPeriod.periodExpenses);

  // Payment breakdown & collection rate from actual sales
  const paymentSumMap = new Map<string, number>();
  let collectedTotal = 0;
  for (const s of filteredSalesRecords) {
    for (const p of s.payments) {
      const converted = Math.max(0, p.amount) * s.exchangeRate * rate;
      paymentSumMap.set(p.methodName, (paymentSumMap.get(p.methodName) ?? 0) + converted);
      if (p.methodId !== 'pm_credit' && !p.methodName.includes('آجل')) {
        collectedTotal += converted;
      }
    }
  }
  const totalSplitPayments = Array.from(paymentSumMap.values()).reduce((sum, a) => sum + a, 0);
  const paymentBreakdown = Array.from(paymentSumMap.entries())
    .map(([methodName, amount]) => ({
      methodName,
      amount,
      pct: totalSplitPayments > 0 ? Math.round((amount / totalSplitPayments) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const collectionRatePct =
    filteredSales > 0 ? Math.min(100, Math.max(0, Math.round((collectedTotal / filteredSales) * 100))) : 0;

  // Inventory Valuation from actual stockLevels * cost
  const productMap = new Map(params.products.map((p) => [p.id, p]));
  const variantMap = new Map(params.variants.map((v) => [v.id, v]));
  const scopedLevels = params.stockLevels.filter((l) => matchScope(l.storeId, l.branchId));

  const inventoryValue =
    scopedLevels.reduce((sum, lvl) => {
      const variant = lvl.variantId ? variantMap.get(lvl.variantId) : undefined;
      const product = productMap.get(lvl.productId);
      const unitCost = variant?.purchaseCost ?? product?.purchaseCost ?? 0;
      return sum + Math.max(0, lvl.quantity) * unitCost;
    }, 0) * rate;

  const customerReceivables = params.customers.reduce((sum, c) => sum + Math.max(0, c.debtBalance), 0) * rate;
  const supplierLiabilities = params.suppliers.reduce((sum, s) => sum + Math.max(0, s.balance), 0) * rate;

  const activeStoresCount = params.stores.filter((s) => s.isActive && (!storeFilter || s.id === storeFilter)).length;
  const activeBranchesCount = params.branches.filter(
    (b) => b.isActive && matchScope(b.storeId, b.id),
  ).length;
  const pendingTransactionsCount = params.syncQueue.filter((q) => q.status !== 'synced').length;

  // Sales Trend grouped by day
  const trendMap = new Map<string, { sales: number; profit: number }>();
  for (const s of filteredSalesRecords) {
    const day = toDayKey(s.soldAt);
    const prev = trendMap.get(day) ?? { sales: 0, profit: 0 };
    prev.sales += s.totalBase * rate;
    prev.profit += (s.totalBase - s.cogsBase) * rate;
    trendMap.set(day, prev);
  }
  const salesTrend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({ date, sales: val.sales, profit: val.profit }));

  // Branch comparison
  const branchComparison = params.branches
    .filter((b) => !storeFilter || b.storeId === storeFilter)
    .map((branch) => {
      const bSales = filteredSalesRecords.filter((s) => s.branchId === branch.id);
      return {
        branchId: branch.id,
        branchName: branch.name,
        sales: bSales.reduce((sum, s) => sum + s.totalBase, 0) * rate,
        invoicesCount: bSales.length,
      };
    });

  // Best selling products
  const productSalesMap = new Map<string, { name: string; qtySold: number; revenue: number }>();
  for (const s of filteredSalesRecords) {
    for (const item of s.items) {
      const prev = productSalesMap.get(item.productId) ?? {
        name: item.productName,
        qtySold: 0,
        revenue: 0,
      };
      prev.qtySold += item.quantity;
      prev.revenue += item.lineTotal * s.exchangeRate * rate;
      productSalesMap.set(item.productId, prev);
    }
  }
  const bestSellingProducts = Array.from(productSalesMap.entries())
    .map(([productId, val]) => ({ productId, ...val }))
    .sort((a, b) => b.qtySold - a.qtySold)
    .slice(0, 8);

  // Low stock alerts & Inventory health %
  const qtyByProduct = new Map<string, number>();
  for (const lvl of scopedLevels) {
    qtyByProduct.set(lvl.productId, (qtyByProduct.get(lvl.productId) ?? 0) + lvl.quantity);
  }
  const activeScopedProducts = params.products.filter(
    (p) => p.isActive && (!storeFilter || p.storeId === storeFilter),
  );
  const allLowStock = activeScopedProducts
    .map((p) => ({
      productId: p.id,
      name: p.name,
      currentQty: qtyByProduct.get(p.id) ?? 0,
      minStock: p.minStock,
    }))
    .filter((item) => item.currentQty <= item.minStock);

  const inventoryHealthPct =
    activeScopedProducts.length > 0
      ? Math.max(
          0,
          Math.round(((activeScopedProducts.length - allLowStock.length) / activeScopedProducts.length) * 100),
        )
      : 0;

  const lowStockAlerts = allLowStock.slice(0, 10);

  const recentInvoices = [...validSales].sort((a, b) => b.soldAt.localeCompare(a.soldAt)).slice(0, 6);

  const cashDifferences = params.cashSessions
    .filter((c) => c.status === 'closed' && (c.difference ?? 0) !== 0 && matchScope(c.storeId, c.branchId))
    .map((c) => ({
      sessionId: c.id,
      cashierName: c.cashierName,
      difference: (c.difference ?? 0) * rate,
      closedAt: c.closedAt,
    }))
    .slice(0, 6);

  const unreadNotifications = params.notifications.filter((n) => !n.isRead).slice(0, 6);

  return {
    todaySales,
    monthlySales,
    filteredSales,
    filteredInvoicesCount: filteredSalesRecords.length,
    grossProfit,
    netProfit,
    totalExpenses,
    inventoryValue,
    customerReceivables,
    supplierLiabilities,
    activeStoresCount,
    activeBranchesCount,
    pendingTransactionsCount,
    salesDeltaPct,
    profitDeltaPct,
    expensesDeltaPct,
    inventoryHealthPct,
    collectionRatePct,
    activeProductsCount: activeScopedProducts.length,
    paymentBreakdown,
    salesTrend,
    branchComparison,
    bestSellingProducts,
    lowStockAlerts,
    recentInvoices,
    cashDifferences,
    unreadNotifications,
  };
}
