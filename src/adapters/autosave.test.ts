import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDoc } from '../core/document';
import { serialize } from '../core/serializer';
import { Autosaver } from './autosave';
import type { AutosaveEntry, StorageAdapter } from './storage';

class MemStorage implements StorageAdapter {
  entries: AutosaveEntry[] = [];
  failPut = false;
  async put(e: AutosaveEntry) {
    if (this.failPut) throw new Error('disk full');
    this.entries.unshift(e);
  }
  async list(id: string) {
    return this.entries.filter((e) => e.documentId === id);
  }
  async remove(id: string) {
    this.entries = this.entries.filter((e) => e.documentId !== id);
  }
}

describe('Autosaver', () => {
  let storage: MemStorage;
  let notices: string[];
  let auto: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    storage = new MemStorage();
    notices = [];
    auto = new Autosaver({
      storage,
      documentId: 'd1',
      getDoc: createDoc,
      onNotice: (m) => notices.push(m),
      now: () => Date.now(),
    });
  });
  afterEach(() => {
    auto.dispose();
    vi.useRealTimers();
  });

  it('writes nothing while the document is clean', async () => {
    await vi.advanceTimersByTimeAsync(60_000);
    expect(storage.entries).toHaveLength(0);
  });

  it('writes every 10 seconds while dirty, with serialized data', async () => {
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(storage.entries).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(storage.entries).toHaveLength(1);
    expect(storage.entries[0].data).toBe(serialize(createDoc()));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(storage.entries).toHaveLength(2);
  });

  it('removes the autosave and stops writing after save', async () => {
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(storage.entries).toHaveLength(1);
    await auto.markSaved();
    expect(storage.entries).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(storage.entries).toHaveLength(0);
  });

  it('offers recovery only when the newest autosave is newer than the saved file', async () => {
    await storage.put({ documentId: 'd1', savedAt: 100, data: 'old' });
    await storage.put({ documentId: 'd1', savedAt: 300, data: 'new' });
    expect((await auto.findRecovery(200))?.data).toBe('new');
    expect(await auto.findRecovery(300)).toBeNull();
    expect(await auto.findRecovery(400)).toBeNull();
    expect((await auto.findRecovery(undefined))?.data).toBe('new');
  });

  it('returns no recovery when there are no autosaves', async () => {
    expect(await auto.findRecovery(0)).toBeNull();
  });

  it('reports a notice on write failure, keeps running, and retries', async () => {
    storage.failPut = true;
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain('disk full');
    storage.failPut = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(storage.entries).toHaveLength(1);
  });
});
