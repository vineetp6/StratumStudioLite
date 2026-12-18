import { describe, expect, it } from 'vitest';
import { createSqliteStorage, type SqlDatabase } from './sqlite-storage';

interface FakeRow {
  id: number;
  document_id: string;
  saved_at: number;
  data: string;
}

/** In-memory fake that understands exactly the statements the adapter issues. */
function fakeDb(opts: { failInsert?: boolean } = {}): SqlDatabase & { rows: FakeRow[]; ddl: string[] } {
  const rows: FakeRow[] = [];
  const ddl: string[] = [];
  let nextId = 1;
  const sorted = (doc: string) =>
    rows.filter((r) => r.document_id === doc).sort((a, b) => b.saved_at - a.saved_at || b.id - a.id);
  return {
    rows,
    ddl,
    async execute(query, v = []) {
      if (query.startsWith('CREATE')) ddl.push(query);
      else if (query.startsWith('INSERT')) {
        if (opts.failInsert) throw new Error('disk full');
        rows.push({ id: nextId++, document_id: v[0] as string, saved_at: v[1] as number, data: v[2] as string });
      } else if (query.includes('NOT IN')) {
        const keep = new Set(sorted(v[0] as string).slice(0, v[1] as number).map((r) => r.id));
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i]!.document_id === v[0] && !keep.has(rows[i]!.id)) rows.splice(i, 1);
        }
      } else if (query.startsWith('DELETE')) {
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i]!.document_id === v[0]) rows.splice(i, 1);
      }
      return undefined;
    },
    async select<T>(_query: string, v: unknown[] = []) {
      return sorted(v[0] as string) as T;
    },
  };
}

describe('createSqliteStorage', () => {
  it('creates the schema once and lists entries newest first', async () => {
    const db = fakeDb();
    const s = createSqliteStorage(db);
    await s.put({ documentId: 'a', savedAt: 1, data: 'one' });
    await s.put({ documentId: 'a', savedAt: 3, data: 'three' });
    await s.put({ documentId: 'a', savedAt: 2, data: 'two' });
    expect((await s.list('a')).map((e) => e.data)).toEqual(['three', 'two', 'one']);
    expect(db.ddl).toHaveLength(2);
  });

  it('keeps only the 5 most recent entries per document', async () => {
    const s = createSqliteStorage(fakeDb());
    for (let i = 1; i <= 8; i++) await s.put({ documentId: 'a', savedAt: i, data: `d${i}` });
    await s.put({ documentId: 'b', savedAt: 1, data: 'b1' });
    expect((await s.list('a')).map((e) => e.savedAt)).toEqual([8, 7, 6, 5, 4]);
    expect(await s.list('b')).toHaveLength(1);
  });

  it('removes all entries for one document only', async () => {
    const s = createSqliteStorage(fakeDb());
    await s.put({ documentId: 'a', savedAt: 1, data: 'x' });
    await s.put({ documentId: 'b', savedAt: 1, data: 'y' });
    await s.remove('a');
    expect(await s.list('a')).toEqual([]);
    expect(await s.list('b')).toHaveLength(1);
  });

  it('rejects when the database fails', async () => {
    const s = createSqliteStorage(fakeDb({ failInsert: true }));
    await expect(s.put({ documentId: 'a', savedAt: 1, data: 'x' })).rejects.toThrow('disk full');
  });
});
