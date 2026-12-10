import type { Sale, StockLevel, SyncQueueItem } from '../types/manager';
import { buildStockLevelId } from './inventoryLogic';

export function createSyncQueueItem(params: {
  id: string;
  idempotencyKey: string;
  orgId: string;
  deviceId: string;
  operationType: SyncQueueItem['operationType'];
  payload: unknown;
  nowIso?: string;
}): SyncQueueItem {
  const ts = params.nowIso ?? new Date().toISOString();
  return {
    id: params.id,
    idempotencyKey: params.idempotencyKey,
    orgId: params.orgId,
    deviceId: params.deviceId,
    operationType: params.operationType,
    payload: params.payload,
    status: 'pending',
    retryCount: 0,
    createdAtIso: ts,
    updatedAtIso: ts,
  };
}

export function enqueueUniqueSyncItem(queue: SyncQueueItem[], item: SyncQueueItem): SyncQueueItem[] {
  if (queue.some((q) => q.idempotencyKey === item.idempotencyKey)) {
    return queue; // Duplicate prevented
  }
  return [...queue, item];
}

export interface ConflictCheckResult {
  status: 'ok' | 'duplicate_already_synced' | 'stock_conflict';
  reasonAr?: string;
}

export function detectOfflineSaleConflict(params: {
  offlineSale: Sale;
  serverIdempotencyKeys: Set<string>;
  serverStockLevels: Map<string, StockLevel>;
  allowNegativeStock: boolean;
}): ConflictCheckResult {
  if (params.serverIdempotencyKeys.has(params.offlineSale.idempotencyKey)) {
    return {
      status: 'duplicate_already_synced',
      reasonAr: `الفاتورة ${params.offlineSale.invoiceNumber} تمت مزامنتها مسبقاً (منع التكرار).`,
    };
  }

  if (!params.allowNegativeStock) {
    for (const item of params.offlineSale.items) {
      const levelId = buildStockLevelId(
        params.offlineSale.warehouseId,
        item.productId,
        item.variantId,
      );
      const serverQty = params.serverStockLevels.get(levelId)?.quantity ?? 0;
      if (serverQty < item.quantity) {
        return {
          status: 'stock_conflict',
          reasonAr: `تعارض مخزون أثناء المزامنة للصنف (${item.productName}): الرصيد السحابي الحالي ${serverQty} والمطلوب خصمه ${item.quantity}. يلزم مراجعة المدير.`,
        };
      }
    }
  }

  return { status: 'ok' };
}

export function markSyncItemRetry(item: SyncQueueItem, errorMessage: string, nowIso?: string): SyncQueueItem {
  const nextRetry = item.retryCount + 1;
  return {
    ...item,
    status: nextRetry >= 5 ? 'failed' : 'pending',
    retryCount: nextRetry,
    errorMessage,
    updatedAtIso: nowIso ?? new Date().toISOString(),
  };
}
