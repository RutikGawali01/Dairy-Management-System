import { create } from 'zustand';
import { request } from '../../utils/api';
import type { StoreStatus } from '../utils/asyncHelper';
import { queryClient } from '../../lib/queryClient';
import { QUERY_KEYS } from '../../queries/keys';

export interface CalculationSnapshot {
  rateChartId?: string;
  rateChartName?: string;
  calculationMethod?: string;
  appliedRate?: number | string;
  baseRate?: number | string;
  fatAdjustment?: number | string;
  snfAdjustment?: number | string;
  formulaDescription?: string;
  calculationTimestamp?: string;
  [key: string]: any;
}

export interface MilkEntry {
  id: string;
  date: string;
  shift: 'MORNING' | 'EVENING';
  quantity: number;
  fat: number;
  snf: number;
  rate: number;
  totalAmount: number;
  customerId: string;
  customerName: string;
  customerCode: number;
  milkType: 'COW' | 'BUFFALO';
  rateChartId?: string | null;
  calculationSnapshot?: CalculationSnapshot | null;
  isCorrected?: boolean;
  isReversed?: boolean;
  correctionReason?: string | null;
  reversalReason?: string | null;
  createdAt: string;
  updatedAt?: string;
  syncStatus?: 'SYNCED' | 'SYNCING' | 'QUEUED' | 'FAILED';
  syncError?: string | null;
  localId?: string;
}

export interface CreateMilkEntryInput {
  customerCode: number | string;
  milkType: 'COW' | 'BUFFALO';
  quantity: number;
  fat: number;
  snf?: number;
  shift: 'MORNING' | 'EVENING';
  customerName?: string;
  customerId?: string;
  date?: string;
  rate?: number;
  totalAmount?: number;
  calculationSnapshot?: CalculationSnapshot | null;
}

export interface QueuedMilkEntry {
  localId: string;
  payload: CreateMilkEntryInput;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
  status: 'QUEUED' | 'SYNCING' | 'FAILED';
}

export interface MilkCollectionState {
  // Data
  collections: MilkEntry[];
  history: MilkEntry[];
  pendingQueue: QueuedMilkEntry[];

  // Status
  status: StoreStatus;
  error: string | null;

  // Actions
  fetchCollections: () => Promise<void>;
  fetchHistory: (startDate?: string, endDate?: string, customerId?: string) => Promise<void>;
  enqueueCollectionEntry: (entry: CreateMilkEntryInput) => string;
  processSyncQueue: () => Promise<void>;
  retryQueuedEntry: (localId: string) => void;
  dismissFailedEntry: (localId: string) => void;
  createCollectionEntry: (entry: CreateMilkEntryInput) => Promise<boolean>;
  addCollectionEntry: (entry: CreateMilkEntryInput) => Promise<boolean>; // Alias
  updateCollectionEntry: (id: string, entry: Partial<CreateMilkEntryInput>) => Promise<boolean>;
  deleteCollectionEntry: (id: string) => Promise<boolean>;
  reset: () => void;
}

export function mapRawMilkEntry(item: any): MilkEntry {
  let dateStr = new Date().toISOString().split('T')[0];
  if (item.date) {
    const d = new Date(item.date);
    dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  return {
    id: item.id,
    date: dateStr,
    shift: item.shift,
    quantity: typeof item.quantity === 'number' ? item.quantity : parseFloat(item.quantity) || 0,
    fat: typeof item.fat === 'number' ? item.fat : parseFloat(item.fat) || 0,
    snf: typeof item.snf === 'number' ? item.snf : parseFloat(item.snf) || 0,
    rate: typeof item.rate === 'number' ? item.rate : parseFloat(item.rate) || 0,
    totalAmount: typeof item.totalAmount === 'number' ? item.totalAmount : parseFloat(item.totalAmount) || 0,
    customerId: item.customerId,
    customerName: item.customer?.name ?? 'Unknown',
    customerCode: item.customer?.code ?? 0,
    milkType: item.milkType,
    rateChartId: item.rateChartId ?? null,
    calculationSnapshot: item.calculationSnapshot ?? null,
    isCorrected: Boolean(item.isCorrected),
    isReversed: Boolean(item.isReversed),
    correctionReason: item.correctionReason ?? null,
    reversalReason: item.reversalReason ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

const MILK_SYNC_QUEUE_KEY = 'smart_dairy_milk_sync_queue_v1';
const SYNC_RETRY_INTERVAL_MS = 3000;

let syncTimerId: ReturnType<typeof setInterval> | null = null;
let isSyncLoopRunning = false;
let onlineListenerRegistered = false;

function loadQueueFromStorage(): QueuedMilkEntry[] {
  try {
    const raw = localStorage.getItem(MILK_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: QueuedMilkEntry) => ({
      ...item,
      status: item.status === 'SYNCING' ? 'QUEUED' : item.status,
    }));
  } catch {
    return [];
  }
}

function saveQueueToStorage(queue: QueuedMilkEntry[]) {
  try {
    if (queue.length === 0) {
      localStorage.removeItem(MILK_SYNC_QUEUE_KEY);
    } else {
      localStorage.setItem(MILK_SYNC_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function buildOptimisticMilkEntry(item: QueuedMilkEntry): MilkEntry {
  const todayStr = new Date().toISOString().split('T')[0];
  return {
    id: item.localId,
    localId: item.localId,
    date: item.payload.date || todayStr,
    shift: item.payload.shift,
    quantity: Number(item.payload.quantity) || 0,
    fat: Number(item.payload.fat) || 0,
    snf: Number(item.payload.snf ?? 0) || 0,
    rate: Number(item.payload.rate ?? 0) || 0,
    totalAmount: Number(item.payload.totalAmount ?? 0) || 0,
    customerId: item.payload.customerId || '',
    customerName: item.payload.customerName || 'Unknown',
    customerCode: Number(item.payload.customerCode) || 0,
    milkType: item.payload.milkType,
    calculationSnapshot: item.payload.calculationSnapshot ?? null,
    isCorrected: false,
    isReversed: false,
    createdAt: item.createdAt,
    syncStatus: item.status,
    syncError: item.lastError ?? null,
  };
}

function isPermanentRejection(err: any): boolean {
  const status = err?.statusCode ?? err?.status ?? err?.response?.status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const initialQueue = loadQueueFromStorage();

const initialMilkData = {
  collections: [] as MilkEntry[],
  history: [] as MilkEntry[],
  pendingQueue: initialQueue,
  status: 'idle' as StoreStatus,
  error: null as string | null,
};

export const useMilkCollectionStore = create<MilkCollectionState>((set, get) => {
  const ensureSyncWorkerRunning = () => {
    if (!onlineListenerRegistered && typeof window !== 'undefined') {
      onlineListenerRegistered = true;
      window.addEventListener('online', () => {
        void get().processSyncQueue();
      });
    }

    const hasQueued = get().pendingQueue.some((q) => q.status === 'QUEUED');
    if (hasQueued && !syncTimerId) {
      syncTimerId = setInterval(() => {
        const stillQueued = get().pendingQueue.some((q) => q.status === 'QUEUED');
        if (!stillQueued) {
          if (syncTimerId) {
            clearInterval(syncTimerId);
            syncTimerId = null;
          }
          return;
        }
        void get().processSyncQueue();
      }, SYNC_RETRY_INTERVAL_MS);
    } else if (!hasQueued && syncTimerId) {
      clearInterval(syncTimerId);
      syncTimerId = null;
    }
  };

  return {
  ...initialMilkData,

  // ── FETCH TODAY'S ENTRIES ──────────────────────────────────────────────────
  fetchCollections: async () => {
    set({ status: 'loading', error: null });
    try {
      const mapped = await queryClient.fetchQuery({
        queryKey: QUERY_KEYS.milk.today(),
        queryFn: async () => {
          const data: any[] = await request('/milk/today');
          return (data ?? []).map((item) => ({ ...mapRawMilkEntry(item), syncStatus: 'SYNCED' as const }));
        },
      });
      const optimisticEntries = get()
        .pendingQueue
        .map(buildOptimisticMilkEntry)
        .filter((opt) => !mapped.some((m) => m.customerId === opt.customerId && m.shift === opt.shift && !m.isReversed));
      set({ collections: [...optimisticEntries, ...mapped], status: 'success' });
      ensureSyncWorkerRunning();
      if (get().pendingQueue.some((q) => q.status === 'QUEUED')) {
        void get().processSyncQueue();
      }
    } catch (err: any) {
      console.error('Failed to fetch milk entries:', err.message);
      const optimisticEntries = get().pendingQueue.map(buildOptimisticMilkEntry);
      set({
        collections: optimisticEntries.length > 0 ? optimisticEntries : get().collections,
        status: 'error',
        error: err.message,
      });
    }
  },

  // ── INSTANT CLIENT ENQUEUE + BACKGROUND RETRY ──────────────────────────────
  enqueueCollectionEntry: (entry) => {
    const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const queueItem: QueuedMilkEntry = {
      localId,
      payload: entry,
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
      status: 'QUEUED',
    };

    const optimisticEntry = buildOptimisticMilkEntry(queueItem);
    const nextQueue = [queueItem, ...get().pendingQueue];
    saveQueueToStorage(nextQueue);

    set({
      pendingQueue: nextQueue,
      collections: [optimisticEntry, ...get().collections],
      error: null,
    });

    ensureSyncWorkerRunning();
    void get().processSyncQueue();
    return localId;
  },

  processSyncQueue: async () => {
    if (isSyncLoopRunning) return;
    isSyncLoopRunning = true;

    try {
      while (true) {
        const nextItem = get().pendingQueue.find((q) => q.status === 'QUEUED');
        if (!nextItem) break;

        // Mark current item as SYNCING in state
        const syncingQueue = get().pendingQueue.map((q) =>
          q.localId === nextItem.localId ? { ...q, status: 'SYNCING' as const } : q
        );
        set({
          pendingQueue: syncingQueue,
          collections: get().collections.map((c) =>
            c.localId === nextItem.localId ? { ...c, syncStatus: 'SYNCING', syncError: null } : c
          ),
        });

        try {
          const res: any = await request('/milk/milk-entry', 'POST', {
            customerCode: String(nextItem.payload.customerCode),
            code: Number(nextItem.payload.customerCode),
            customerId: nextItem.payload.customerId,
            shift: nextItem.payload.shift,
            milkType: nextItem.payload.milkType,
            quantity: Number(nextItem.payload.quantity),
            fat: Number(nextItem.payload.fat),
            ...(Number(nextItem.payload.snf) > 0 ? { snf: Number(nextItem.payload.snf) } : {}),
            date: nextItem.payload.date,
          });

          const savedEntry = mapRawMilkEntry(res);
          savedEntry.syncStatus = 'SYNCED';
          if (nextItem.payload.customerName && savedEntry.customerName === 'Unknown') {
            savedEntry.customerName = nextItem.payload.customerName;
          }
          if (nextItem.payload.customerCode && !savedEntry.customerCode) {
            savedEntry.customerCode = Number(nextItem.payload.customerCode);
          }

          const remainingQueue = get().pendingQueue.filter((q) => q.localId !== nextItem.localId);
          saveQueueToStorage(remainingQueue);

          set({
            pendingQueue: remainingQueue,
            collections: get().collections.map((c) => (c.localId === nextItem.localId ? savedEntry : c)),
          });

          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.milk.all });
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.stats() });
        } catch (err: any) {
          const permanent = isPermanentRejection(err);
          const nextStatus: 'QUEUED' | 'FAILED' = permanent ? 'FAILED' : 'QUEUED';
          const errMsg = err?.message || 'Failed to sync milk entry';

          const updatedQueue = get().pendingQueue.map((q) =>
            q.localId === nextItem.localId
              ? { ...q, status: nextStatus, attempts: q.attempts + 1, lastError: errMsg }
              : q
          );
          saveQueueToStorage(updatedQueue);

          set({
            pendingQueue: updatedQueue,
            collections: get().collections.map((c) =>
              c.localId === nextItem.localId
                ? { ...c, syncStatus: nextStatus, syncError: errMsg }
                : c
            ),
          });

          // If transient failure (network/5xx), break this pass and wait for next retry cycle
          if (!permanent) {
            break;
          }
        }
      }
    } finally {
      isSyncLoopRunning = false;
      ensureSyncWorkerRunning();
    }
  },

  retryQueuedEntry: (localId) => {
    const nextQueue = get().pendingQueue.map((q) =>
      q.localId === localId ? { ...q, status: 'QUEUED' as const, lastError: null } : q
    );
    saveQueueToStorage(nextQueue);
    set({
      pendingQueue: nextQueue,
      collections: get().collections.map((c) =>
        c.localId === localId ? { ...c, syncStatus: 'QUEUED', syncError: null } : c
      ),
    });
    ensureSyncWorkerRunning();
    void get().processSyncQueue();
  },

  dismissFailedEntry: (localId) => {
    const nextQueue = get().pendingQueue.filter((q) => q.localId !== localId);
    saveQueueToStorage(nextQueue);
    set({
      pendingQueue: nextQueue,
      collections: get().collections.filter((c) => c.localId !== localId),
    });
    ensureSyncWorkerRunning();
  },

  // ── FETCH HISTORICAL ENTRIES ───────────────────────────────────────────────
  fetchHistory: async (startDate?: string, endDate?: string, customerId?: string) => {
    set({ status: 'loading', error: null });
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (customerId) params.set('customerId', customerId);

      const qs = params.toString() ? `?${params.toString()}` : '';
      const data: any[] = await request(`/milk/history${qs}`);
      const mapped: MilkEntry[] = (data ?? []).map(mapRawMilkEntry);
      set({ history: mapped, status: 'success' });
    } catch (err: any) {
      console.error('Failed to fetch milk history:', err.message);
      set({ status: 'error', error: err.message });
    }
  },

  // ── CREATE ENTRY ───────────────────────────────────────────────────────────
  createCollectionEntry: async (entry) => {
    set({ status: 'loading', error: null });
    try {
      const res: any = await request('/milk/milk-entry', 'POST', {
        customerCode: String(entry.customerCode),
        code: Number(entry.customerCode),
        customerId: entry.customerId,
        shift: entry.shift,
        milkType: entry.milkType,
        quantity: Number(entry.quantity),
        fat: Number(entry.fat),
        ...(Number(entry.snf) > 0 ? { snf: Number(entry.snf) } : {}),
        date: entry.date,
      });

      const newEntry = mapRawMilkEntry(res);
      if (entry.customerName && newEntry.customerName === 'Unknown') {
        newEntry.customerName = entry.customerName;
      }
      if (entry.customerCode && !newEntry.customerCode) {
        newEntry.customerCode = Number(entry.customerCode);
      }

      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.milk.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.stats() });
      set({ collections: [newEntry, ...get().collections], status: 'success' });
      return true;
    } catch (err: any) {
      set({ error: err.message || 'Failed to record milk entry', status: 'error' });
      return false;
    }
  },

  addCollectionEntry: (entry) => get().createCollectionEntry(entry),

  // ── UPDATE ENTRY ───────────────────────────────────────────────────────────
  updateCollectionEntry: async (id, entry) => {
    set({ status: 'loading', error: null });
    try {
      const payload: any = {};
      if (entry.customerCode) payload.customerCode = String(entry.customerCode);
      if (entry.shift) payload.shift = entry.shift;
      if (entry.milkType) payload.milkType = entry.milkType;
      if (entry.quantity) payload.quantity = Number(entry.quantity);
      if (entry.fat !== undefined) payload.fat = Number(entry.fat);
      if (entry.snf !== undefined) payload.snf = Number(entry.snf);

      const res: any = await request(`/milk/${id}`, 'PATCH', payload);
      const updatedEntry = mapRawMilkEntry(res);

      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.milk.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.stats() });
      set({ 
        collections: get().collections.map(c => c.id === id ? updatedEntry : c),
        history: get().history.map(c => c.id === id ? updatedEntry : c),
        status: 'success' 
      });
      return true;
    } catch (err: any) {
      set({ error: err.message || 'Failed to update milk entry', status: 'error' });
      return false;
    }
  },

  // ── DELETE ENTRY ───────────────────────────────────────────────────────────
  deleteCollectionEntry: async (id) => {
    set({ status: 'loading', error: null });
    try {
      await request(`/milk/${id}`, 'DELETE');
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.milk.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.stats() });
      set({ 
        collections: get().collections.filter((c) => c.id !== id),
        history: get().history.filter((c) => c.id !== id),
        status: 'success' 
      });
      return true;
    } catch (err: any) {
      console.error('Delete entry failed:', err.message);
      set({ status: 'error', error: err.message });
      return false;
    }
  },

  reset: () => {
    if (syncTimerId) {
      clearInterval(syncTimerId);
      syncTimerId = null;
    }
    saveQueueToStorage([]);
    set({ ...initialMilkData, pendingQueue: [] });
  },
};
});
