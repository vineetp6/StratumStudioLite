import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { createIndexedDbStorage } from './indexeddb-storage';
import type { AutosaveEntry, StorageAdapter } from './storage';

const entry = (documentId: string, savedAt: number): AutosaveEntry => ({
  documentId,
  savedAt,
  data: `${documentId}@${savedAt}`,
});

describe('IndexedDB StorageAdapter', () => {
  let store: StorageAdapter;
  beforeEach(() => {
    store = createIndexedDbStorage({ factory: new IDBFactory() });
  });

  it('returns an empty list for an unknown document', async () => {
    expect(await store.list('missing')).toEqual([]);
  });

  it('lists entries newest first', async () => {
    await store.put(entry('a', 1));
    await store.put(entry('a', 3));
    await store.put(entry('a', 2));
    expect((await store.list('a')).map((e) => e.savedAt)).toEqual([3, 2, 1]);
  });

  it('retains only the most recent 5 entries per document', async () => {
    for (let t = 1; t <= 8; t++) await store.put(entry('a', t));
    expect((await store.list('a')).map((e) => e.savedAt)).toEqual([8, 7, 6, 5, 4]);
  });

  it('keeps documents independent when pruning and removing', async () => {
    for (let t = 1; t <= 6; t++) await store.put(entry('a', t));
    await store.put(entry('b', 1));
    expect(await store.list('b')).toEqual([entry('b', 1)]);
    await store.remove('a');
    expect(await store.list('a')).toEqual([]);
    expect(await store.list('b')).toHaveLength(1);
  });

  it('remove on an unknown document is a no-op', async () => {
    await expect(store.remove('nope')).resolves.toBeUndefined();
  });
});
