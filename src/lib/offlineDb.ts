import Dexie, { type Table } from 'dexie';

export interface OfflineQueuedGrievance {
  id?: number;
  clientId: string;
  rawInput: string;
  language: 'en' | 'hi';
  lifeEvent: string;
  consentAccepted: boolean;
  provisionalTicket: string;
  provisionalHash: string;
  createdAt: string;
  synced: 0 | 1;
  syncError?: string;
}

export interface OfflineCacheEntry {
  key: string;
  value: string;
  updatedAt: string;
}

class JanSetuOfflineDatabase extends Dexie {
  queuedGrievances!: Table<OfflineQueuedGrievance, number>;
  cachedState!: Table<OfflineCacheEntry, string>;

  constructor() {
    super('JanSetuOfflineDB');
    this.version(1).stores({
      queuedGrievances: '++id, clientId, synced, createdAt',
      cachedState: 'key, updatedAt',
    });
  }
}

export const offlineDb =
  typeof window !== 'undefined' ? new JanSetuOfflineDatabase() : null;

export async function enqueueOfflineGrievance(
  entry: Omit<OfflineQueuedGrievance, 'id' | 'synced'>
): Promise<OfflineQueuedGrievance> {
  const record: OfflineQueuedGrievance = {
    ...entry,
    synced: 0,
  };
  if (!offlineDb) return record;
  const id = await offlineDb.queuedGrievances.add(record);
  return { ...record, id };
}

export async function getPendingOfflineGrievances(): Promise<
  OfflineQueuedGrievance[]
> {
  if (!offlineDb) return [];
  return offlineDb.queuedGrievances.where('synced').equals(0).toArray();
}

export async function markOfflineGrievanceSynced(id: number) {
  if (!offlineDb) return;
  await offlineDb.queuedGrievances.update(id, { synced: 1, syncError: undefined });
}

export async function markOfflineGrievanceError(id: number, errorMsg: string) {
  if (!offlineDb) return;
  await offlineDb.queuedGrievances.update(id, { syncError: errorMsg });
}
