/** One autosaved snapshot of a document's working state. */
export interface AutosaveEntry {
  readonly documentId: string;
  /** Epoch milliseconds when the snapshot was taken. */
  readonly savedAt: number;
  /** Serialized working state (canonical project JSON). */
  readonly data: string;
}

/** Persistence for autosave entries. Methods reject if the underlying store fails. */
export interface StorageAdapter {
  /** Store an entry, then prune the document to its most recent entries. */
  put(entry: AutosaveEntry): Promise<void>;
  /** Entries for a document, newest first. */
  list(documentId: string): Promise<AutosaveEntry[]>;
  /** Remove every entry for a document. */
  remove(documentId: string): Promise<void>;
}

/** Requirement 7.7: retained autosave entries per document. */
export const MAX_AUTOSAVE_ENTRIES = 5;
