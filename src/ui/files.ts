import type { FileAdapter } from '../adapters/file';
import type { AppStore } from './store';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Opens a project via the file adapter. On any failure the current document stays as it was. */
export async function openFromDisk(store: AppStore, file: FileAdapter): Promise<boolean> {
  try {
    const f = await file.open('project');
    if (!f) return false;
    return store.openProject(f.text, f.name).ok;
  } catch (e) {
    store.notify('error', message(e));
    return false;
  }
}

/** Saves the project. Returns true when the adapter finished without error (a cancelled dialog also returns true). */
export async function saveToDisk(store: AppStore, file: FileAdapter): Promise<boolean> {
  try {
    const name = store.getState().fileName || 'Untitled';
    await file.save('project', `${name}.stratum.json`, store.serializeProject());
    store.notify('info', 'Save finished.');
    return true;
  } catch (e) {
    store.notify('error', message(e));
    return false;
  }
}

const TOKENS_KEY = 'stratum.tokens.v1';

/** Tokens are not part of the project file format, so they persist in local storage between launches. */
export function loadSavedTokens<T>(isValid: (v: unknown) => v is T): T | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(TOKENS_KEY);
    if (!raw) return undefined;
    const v: unknown = JSON.parse(raw);
    return isValid(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

export function saveTokens(value: unknown): void {
  try {
    globalThis.localStorage?.setItem(TOKENS_KEY, JSON.stringify(value));
  } catch {
    // Storage may be full or unavailable; tokens stay in memory.
  }
}
