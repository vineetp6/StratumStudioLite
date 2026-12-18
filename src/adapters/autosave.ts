/**
 * Autosaver (Req 7.1, 7.2, 7.5, 7.6).
 *
 * - While the document is dirty, a snapshot is written every `intervalMs`
 *   (default 10 s, the Req 7.1 maximum). Nothing is written while clean.
 * - `findRecovery` returns the newest autosave only if it is newer than the
 *   last saved project file.
 * - `markSaved` clears the dirty flag and removes the document's autosaves.
 * - A failed write reports a non-blocking notice and leaves the document dirty,
 *   so the next tick retries. Nothing is thrown to the caller.
 */
import type { Doc } from '../core/document';
import { serialize, type SerializeOptions } from '../core/serializer';
import type { AutosaveEntry, StorageAdapter } from './storage';

export const AUTOSAVE_INTERVAL_MS = 10_000;

export interface AutosaveTimer {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface AutosaverOptions {
  storage: StorageAdapter;
  documentId: string;
  /** Returns the current working document. */
  getDoc: () => Doc;
  /** Returns serialize options (name, assets) for the current document. */
  getSerializeOptions?: () => SerializeOptions;
  /** Non-blocking notice shown when an autosave write fails (Req 7.6). */
  onNotice: (message: string) => void;
  intervalMs?: number;
  /** Clock in epoch ms. Defaults to Date.now. */
  now?: () => number;
  /** Timer functions. Defaults to the global ones. */
  timer?: AutosaveTimer;
}

const defaultTimer: AutosaveTimer = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
};

export class Autosaver {
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly timer: AutosaveTimer;
  private handle: unknown = undefined;
  private running = false;
  private dirty = false;
  private writing = false;
  /** Incremented on each save so a write in flight across a save is undone. */
  private saveEpoch = 0;

  constructor(private readonly opts: AutosaverOptions) {
    this.intervalMs = Math.min(opts.intervalMs ?? AUTOSAVE_INTERVAL_MS, AUTOSAVE_INTERVAL_MS);
    this.now = opts.now ?? Date.now;
    this.timer = opts.timer ?? defaultTimer;
  }

  /** Called on every document change. Starts periodic writes. */
  markDirty(): void {
    this.dirty = true;
    if (!this.running) {
      this.running = true;
      this.handle = this.timer.setInterval(() => void this.flush(), this.intervalMs);
    }
  }

  /** Called after the document is saved to a project file. Removes autosaves. */
  async markSaved(): Promise<void> {
    this.dirty = false;
    this.saveEpoch++;
    this.stopTimer();
    try {
      await this.opts.storage.remove(this.opts.documentId);
    } catch (e) {
      this.notice('remove', e);
    }
  }

  /** Stops periodic writes without touching stored entries. */
  dispose(): void {
    this.stopTimer();
  }

  /**
   * Returns the newest autosave if it is newer than `lastSavedAt` (epoch ms of
   * the last saved project file, or undefined if never saved). Otherwise null.
   */
  async findRecovery(lastSavedAt: number | undefined): Promise<AutosaveEntry | null> {
    let entries: AutosaveEntry[];
    try {
      entries = await this.opts.storage.list(this.opts.documentId);
    } catch (e) {
      this.notice('read', e);
      return null;
    }
    const newest = entries.reduce<AutosaveEntry | null>(
      (best, e) => (best === null || e.savedAt > best.savedAt ? e : best),
      null,
    );
    if (newest === null) return null;
    return lastSavedAt === undefined || newest.savedAt > lastSavedAt ? newest : null;
  }

  /** Writes one snapshot now if the document is dirty. Never throws. */
  async flush(): Promise<void> {
    if (!this.dirty || this.writing) return;
    this.writing = true;
    const epoch = this.saveEpoch;
    try {
      const data = serialize(this.opts.getDoc(), this.opts.getSerializeOptions?.());
      await this.opts.storage.put({ documentId: this.opts.documentId, savedAt: this.now(), data });
      if (epoch !== this.saveEpoch) {
        // A save happened while this write was in flight; drop the stale entry.
        await this.opts.storage.remove(this.opts.documentId);
      }
    } catch (e) {
      this.notice('write', e);
    } finally {
      this.writing = false;
    }
  }

  private stopTimer(): void {
    if (this.running) this.timer.clearInterval(this.handle);
    this.running = false;
    this.handle = undefined;
  }

  private notice(op: 'write' | 'read' | 'remove', e: unknown): void {
    const reason = e instanceof Error ? e.message : String(e);
    try {
      this.opts.onNotice(`Autosave ${op} failed: ${reason}. Your work is still open; autosave will retry.`);
    } catch {
      // A failing notice callback must not stop autosave.
    }
  }
}
