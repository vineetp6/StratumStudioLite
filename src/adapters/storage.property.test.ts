import { IDBFactory } from 'fake-indexeddb';
import * as fc from 'fast-check';
import { describe, it } from 'vitest';
import { createIndexedDbStorage } from './indexeddb-storage';
import { createSqliteStorage, type SqlDatabase } from './sqlite-storage';
import { MAX_AUTOSAVE_ENTRIES, type AutosaveEntry, type StorageAdapter } from './storage';

interface FakeRow {
  id: number;
  document_id: string;
  saved_at: number;
  data: string;
}

/** In-memory fake understanding exactly the statements the SQLite adapter issues. */
function fakeSqlDb(): SqlDatabase {
  const rows: FakeRow[] = [];
  let nextId = 1;
  const sorted = (doc: string) =>
    rows.filter((r) => r.document_id === doc).sort((a, b) => b.saved_at - a.saved_at || b.id - a.id);
  return {
    async execute(query, v = []) {
      if (query.startsWith('INSERT')) {
        rows.push({ id: nextId++, document_id: v[0] as string, saved_at: v[1] as number, data: v[2] as string });
      } else if (query.includes('NOT IN')) {
        const keep = new Set(sorted(v[0] as string).slice(0, v[1] as number).map((r) => r.id));
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i]!.document_id === v[0] && !keep.has(rows[i]!.id)) rows.splice(i, 1);
        }
      }
      return undefined;
    },
    async select<T>(_query: string, v: unknown[] = []) {
      return sorted(v[0] as string) as T;
    },
  };
}

const backends: [string, () => StorageAdapter][] = [
  ['IndexedDB', () => createIndexedDbStorage({ factory: new IDBFactory() })],
  ['SQLite (in-memory fake)', () => createSqliteStorage(fakeSqlDb())],
];

describe.each(backends)('Autosave retention: %s', (_name, make) => {
  // Feature: stratum-studio-lite, Property 13: Autosave retention
  // **Validates: Requirements 7.7**
  it('after N puts the list holds min(N, 5) entries and they are the most recent', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer({ min: 0, max: 50 }), { maxLength: 20 }), async (times) => {
        const store = make();
        const written: AutosaveEntry[] = times.map((savedAt, i) => ({
          documentId: 'doc',
          savedAt,
          data: `w${i}`,
        }));
        for (const e of written) await store.put(e);

        // Model: newest savedAt first, later write wins ties.
        const expected = written
          .map((e, i) => ({ e, i }))
          .sort((a, b) => b.e.savedAt - a.e.savedAt || b.i - a.i)
          .slice(0, MAX_AUTOSAVE_ENTRIES)
          .map((x) => x.e);

        const actual = await store.list('doc');
        return (
          actual.length === Math.min(times.length, MAX_AUTOSAVE_ENTRIES) &&
          JSON.stringify(actual) === JSON.stringify(expected)
        );
      }),
      { numRuns: 100 },
    );
  });
});
