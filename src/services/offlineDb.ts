import { openDB, type IDBPDatabase } from 'idb';
import type { SyncQueueItem } from '../types/manager';

const DB_NAME = 'manager_offline_v1';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getOfflineDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('org_cache')) {
          db.createObjectStore('org_cache', { keyPath: 'orgId' });
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const store = db.createObjectStore('sync_queue', { keyPath: 'id' });
          store.createIndex('orgId', 'orgId', { unique: false });
          store.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
        }
        if (!db.objectStoreNames.contains('device_meta')) {
          db.createObjectStore('device_meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveOrgCacheSnapshot(orgId: string, snapshot: unknown): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('org_cache', {
      orgId,
      snapshot,
      cachedAtIso: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('تعذر حفظ النسخة المحلية في IndexedDB:', err);
  }
}

export async function loadOrgCacheSnapshot<T>(orgId: string): Promise<{ snapshot: T; cachedAtIso: string } | null> {
  try {
    const db = await getOfflineDb();
    const rec = await db.get('org_cache', orgId);
    return rec ? { snapshot: rec.snapshot as T, cachedAtIso: rec.cachedAtIso as string } : null;
  } catch {
    return null;
  }
}

export async function getOfflineSyncQueue(orgId: string): Promise<SyncQueueItem[]> {
  try {
    const db = await getOfflineDb();
    const all = (await db.getAllFromIndex('sync_queue', 'orgId', orgId)) as SyncQueueItem[];
    return all.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  } catch {
    return [];
  }
}

export async function putSyncQueueItem(item: SyncQueueItem): Promise<void> {
  const db = await getOfflineDb();
  await db.put('sync_queue', item);
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete('sync_queue', id);
}

export async function getOrCreateLocalDeviceId(): Promise<string> {
  try {
    const db = await getOfflineDb();
    const existing = await db.get('device_meta', 'current_device_id');
    if (existing?.value) return String(existing.value);
    const id = `dev_${crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Date.now()}`;
    await db.put('device_meta', { key: 'current_device_id', value: id });
    return id;
  } catch {
    return `dev_web_${Date.now()}`;
  }
}
