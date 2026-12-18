import { MAX_AUTOSAVE_ENTRIES, type AutosaveEntry, type StorageAdapter } from './storage';

/** The subset of @tauri-apps/plugin-sql's Database used by the adapter. */
export interface SqlDatabase {
  execute(query: string, bindValues?: unknown[]): Promise<unknown>;
  select<T>(query: string, bindValues?: unknown[]): Promise<T>;
}

/** Default database location (relative to the app config dir, resolved by the plugin). */
export const DEFAULT_SQLITE_URL = 'sqlite:stratum-autosave.db';

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS autosave (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  data TEXT NOT NULL
)`;
const CREATE_INDEX = 'CREATE INDEX IF NOT EXISTS autosave_by_document ON autosave (document_id, saved_at, id)';

interface Row {
  document_id: string;
  saved_at: number;
  data: string;
}

/** Open the plugin database lazily so tests and browser mode never load the Tauri module. */
export async function openSqliteDatabase(url: string = DEFAULT_SQLITE_URL): Promise<SqlDatabase> {
  const { default: Database } = await import('@tauri-apps/plugin-sql');
  return Database.load(url);
}

/** StorageAdapter backed by a single-file SQLite database (desktop mode). */
export function createSqliteStorage(db: SqlDatabase | Promise<SqlDatabase> = openSqliteDatabase()): StorageAdapter {
  let ready: Promise<SqlDatabase> | undefined;
  const init = (): Promise<SqlDatabase> => {
    ready ??= (async () => {
      const handle = await db;
      await handle.execute(CREATE_TABLE);
      await handle.execute(CREATE_INDEX);
      return handle;
    })();
    // Allow a retry after a failed initialisation.
    ready.catch(() => {
      ready = undefined;
    });
    return ready;
  };

  return {
    async put(entry) {
      const handle = await init();
      await handle.execute('INSERT INTO autosave (document_id, saved_at, data) VALUES ($1, $2, $3)', [
        entry.documentId,
        entry.savedAt,
        entry.data,
      ]);
      await handle.execute(
        `DELETE FROM autosave WHERE document_id = $1 AND id NOT IN (
           SELECT id FROM autosave WHERE document_id = $1 ORDER BY saved_at DESC, id DESC LIMIT $2)`,
        [entry.documentId, MAX_AUTOSAVE_ENTRIES],
      );
    },
    async list(documentId) {
      const handle = await init();
      const rows = await handle.select<Row[]>(
        'SELECT document_id, saved_at, data FROM autosave WHERE document_id = $1 ORDER BY saved_at DESC, id DESC',
        [documentId],
      );
      return rows.map((r): AutosaveEntry => ({ documentId: r.document_id, savedAt: r.saved_at, data: r.data }));
    },
    async remove(documentId) {
      const handle = await init();
      await handle.execute('DELETE FROM autosave WHERE document_id = $1', [documentId]);
    },
  };
}
