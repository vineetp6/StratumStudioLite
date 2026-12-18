import { MAX_AUTOSAVE_ENTRIES, type AutosaveEntry, type StorageAdapter } from './storage';

const STORE = 'autosave';
const INDEX = 'byDocument';

interface Row extends AutosaveEntry {
  id?: number;
}

const toEntry = ({ documentId, savedAt, data }: Row): AutosaveEntry => ({ documentId, savedAt, data });

/** Newest first; insertion order (id) breaks savedAt ties. */
const newestFirst = (a: Row, b: Row): number => b.savedAt - a.savedAt || (b.id ?? 0) - (a.id ?? 0);

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openDb(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      store.createIndex(INDEX, 'documentId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Cannot open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

export interface IndexedDbStorageOptions {
  readonly dbName?: string;
  /** Defaults to the global `indexedDB`. */
  readonly factory?: IDBFactory;
}

export function createIndexedDbStorage(options: IndexedDbStorageOptions = {}): StorageAdapter {
  const factory = options.factory ?? indexedDB;
  const dbName = options.dbName ?? 'stratum-studio-autosave';
  let dbPromise: Promise<IDBDatabase> | undefined;
  const db = (): Promise<IDBDatabase> => {
    dbPromise ??= openDb(factory, dbName).catch((e: unknown) => {
      dbPromise = undefined; // allow retry after a failed open
      throw e;
    });
    return dbPromise;
  };

  return {
    async put(entry) {
      const conn = await db();
      const tx = conn.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const finished = done(tx);
      store.add(toEntry(entry));
      const rows = (await request(store.index(INDEX).getAll(entry.documentId))) as Row[];
      rows.sort(newestFirst);
      for (const stale of rows.slice(MAX_AUTOSAVE_ENTRIES)) store.delete(stale.id as number);
      await finished;
    },

    async list(documentId) {
      const conn = await db();
      const tx = conn.transaction(STORE, 'readonly');
      const rows = (await request(tx.objectStore(STORE).index(INDEX).getAll(documentId))) as Row[];
      return rows.sort(newestFirst).map(toEntry);
    },

    async remove(documentId) {
      const conn = await db();
      const tx = conn.transaction(STORE, 'readwrite');
      const finished = done(tx);
      const store = tx.objectStore(STORE);
      const keys = await request(store.index(INDEX).getAllKeys(documentId));
      for (const key of keys) store.delete(key);
      await finished;
    },
  };
}
