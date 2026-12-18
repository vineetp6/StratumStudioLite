import { describe, expect, it, vi } from 'vitest';
import { createEnvironment, type EnvironmentHost } from './environment';
import type { StorageAdapter } from './storage';
import type { FileAdapter } from './file';

const sqlite = { tag: 'sqlite' } as unknown as StorageAdapter;
const idb = { tag: 'idb' } as unknown as StorageAdapter;
const tauriFile = { tag: 'tauri' } as unknown as FileAdapter;
const browserFile = { tag: 'browser' } as unknown as FileAdapter;

function setup(host: Partial<EnvironmentHost>) {
  const factories = {
    createSqliteStorage: vi.fn(() => sqlite),
    createIndexedDbStorage: vi.fn(() => idb),
    createTauriFileAdapter: vi.fn(() => tauriFile),
    createBrowserFileAdapter: vi.fn(() => browserFile),
  };
  const onNotice = vi.fn();
  const fullHost: EnvironmentHost = {
    isTauri: () => true,
    exeDir: async () => 'C:\\app',
    exists: async () => false,
    mkdir: async () => {},
    ...host,
  };
  return { factories, onNotice, run: () => createEnvironment({ host: fullHost, factories, onNotice }) };
}

describe('createEnvironment', () => {
  it('uses IndexedDB and the browser file adapter outside Tauri', async () => {
    const { run } = setup({ isTauri: () => false });
    const env = await run();
    expect(env).toMatchObject({ mode: 'browser', storage: idb, file: browserFile });
  });

  it('uses default SQLite storage for an installed desktop app', async () => {
    const { run, factories } = setup({ exists: async (p) => p.endsWith('uninstall.exe') });
    const env = await run();
    expect(env).toMatchObject({ mode: 'desktop', storage: sqlite, file: tauriFile });
    expect(factories.createSqliteStorage).toHaveBeenCalledWith();
  });

  it('creates data/ and points SQLite into it when portable.flag exists', async () => {
    const mkdir = vi.fn(async () => {});
    const { run, factories } = setup({
      exists: async (p) => p.endsWith('portable.flag') || p.endsWith('uninstall.exe'),
      mkdir,
    });
    const env = await run();
    expect(mkdir).toHaveBeenCalledWith('C:\\app\\data');
    expect(factories.createSqliteStorage).toHaveBeenCalledWith('sqlite:C:\\app\\data\\stratum-autosave.db');
    expect(env).toMatchObject({ mode: 'portable', storage: sqlite, dataDir: 'C:\\app\\data' });
  });

  it('is portable when no installer marker exists', async () => {
    const { run } = setup({});
    expect((await run()).mode).toBe('portable');
  });

  it('falls back to IndexedDB and notifies when data/ cannot be created', async () => {
    const { run, onNotice } = setup({
      mkdir: async () => {
        throw new Error('read-only');
      },
    });
    const env = await run();
    expect(env).toMatchObject({ mode: 'portable', storage: idb, file: tauriFile });
    expect(env.dataDir).toBeUndefined();
    expect(onNotice).toHaveBeenCalledTimes(1);
    expect(onNotice.mock.calls[0][0]).toContain('read-only');
  });
});
