import type { FileAdapter } from './file';
import type { StorageAdapter } from './storage';
import { createBrowserFileAdapter } from './browser-file';
import { createIndexedDbStorage } from './indexeddb-storage';
import { createSqliteStorage, openSqliteDatabase } from './sqlite-storage';
import { createTauriFileAdapter } from './tauri-file';

/** Explicit portable opt-in: an empty file with this name beside the executable. */
export const PORTABLE_FLAG = 'portable.flag';
/** Written by the NSIS installer beside the executable; its absence means the exe was not installed. */
export const INSTALLER_MARKER = 'uninstall.exe';
export const DATA_DIR = 'data';
export const SQLITE_FILE = 'stratum-autosave.db';

/** Host capabilities used for environment detection, injectable for tests. */
export interface EnvironmentHost {
  /** True when running inside the Tauri webview. */
  isTauri(): boolean;
  /** Directory that contains the executable (no trailing separator needed). */
  exeDir(): Promise<string>;
  exists(path: string): Promise<boolean>;
  /** Create a directory (recursive). Rejects on failure. */
  mkdir(path: string): Promise<void>;
}

export interface AdapterFactories {
  createSqliteStorage(url?: string): StorageAdapter;
  createIndexedDbStorage(): StorageAdapter;
  createTauriFileAdapter(): FileAdapter;
  createBrowserFileAdapter(): FileAdapter;
}

export interface EnvironmentOptions {
  host?: EnvironmentHost;
  factories?: Partial<AdapterFactories>;
  /** Called with a user-facing message when portable setup falls back to IndexedDB (Req 22.5). */
  onNotice?: (message: string) => void;
}

export interface Environment {
  mode: 'desktop' | 'portable' | 'browser';
  storage: StorageAdapter;
  file: FileAdapter;
  /** Absolute data folder when portable mode is active. */
  dataDir?: string;
}

const joinPath = (dir: string, name: string): string => {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.replace(/[\\/]+$/, '') + sep + name;
};

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const defaultFactories: AdapterFactories = {
  createSqliteStorage: (url) => createSqliteStorage(url ? openSqliteDatabase(url) : undefined),
  createIndexedDbStorage: () => createIndexedDbStorage(),
  createTauriFileAdapter: () => createTauriFileAdapter(),
  createBrowserFileAdapter: () => createBrowserFileAdapter(),
};

export function defaultHost(): EnvironmentHost {
  return {
    isTauri: () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window,
    // On Windows the resource dir of a release build is the executable's folder.
    exeDir: async () => (await import('@tauri-apps/api/path')).resourceDir(),
    exists: async (p) => (await import('@tauri-apps/plugin-fs')).exists(p),
    mkdir: async (p) => (await import('@tauri-apps/plugin-fs')).mkdir(p, { recursive: true }),
  };
}

/** Portable when `portable.flag` is present or the installer marker is absent. */
export async function detectPortable(host: EnvironmentHost, dir: string): Promise<boolean> {
  if (await host.exists(joinPath(dir, PORTABLE_FLAG))) return true;
  return !(await host.exists(joinPath(dir, INSTALLER_MARKER)));
}

/** Choose storage and file adapters for the current environment (Req 22.2, 22.3, 22.5). */
export async function createEnvironment(options: EnvironmentOptions = {}): Promise<Environment> {
  const host = options.host ?? defaultHost();
  const f: AdapterFactories = { ...defaultFactories, ...options.factories };

  if (!host.isTauri()) {
    return { mode: 'browser', storage: f.createIndexedDbStorage(), file: f.createBrowserFileAdapter() };
  }
  const file = f.createTauriFileAdapter();

  let portable: boolean;
  let dir = '';
  try {
    dir = await host.exeDir();
    portable = await detectPortable(host, dir);
  } catch {
    portable = false;
  }
  if (!portable) return { mode: 'desktop', storage: f.createSqliteStorage(), file };

  const dataDir = joinPath(dir, DATA_DIR);
  try {
    await host.mkdir(dataDir);
  } catch (e) {
    options.onNotice?.(
      `Could not create the data folder (${reason(e)}). Autosaves will use browser storage instead and may not travel with the app.`,
    );
    return { mode: 'portable', storage: f.createIndexedDbStorage(), file };
  }
  // The SQL plugin joins relative urls onto the app config dir; an absolute path replaces it.
  return { mode: 'portable', storage: f.createSqliteStorage(`sqlite:${joinPath(dataDir, SQLITE_FILE)}`), file, dataDir };
}
